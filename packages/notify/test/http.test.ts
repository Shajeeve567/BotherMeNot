import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isTemporaryStatus,
  parseRetryAfterHeader,
  postJson,
  RETRY_AFTER_MAX_MS,
  RETRY_AFTER_MIN_MS,
} from "../src/http.js";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonResponse(body: unknown, status: number, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("postJson", () => {
  it("POSTs JSON without following redirects and returns ok for a successful response", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const outcome = await postJson("https://example.test/hook", { hello: "world" });

    expect(outcome).toEqual({ kind: "ok" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.test/hook",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hello: "world" }),
        redirect: "error",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("returns network for fetch failures and timeouts", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    await expect(postJson("https://example.test/hook", {})).resolves.toEqual({ kind: "network" });
  });

  it("returns a plain status outcome for non-429 failures", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: "provider detail" }, 500, { "retry-after": "10" }));

    const outcome = await postJson("https://example.test/hook", {});

    expect(outcome).toEqual({ kind: "status", status: 500, retryAfterMs: null });
    expect(JSON.stringify(outcome)).not.toContain("provider detail");
  });

  it("parses a 429 Retry-After header in seconds", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 429, headers: { "retry-after": "12" } }));
    await expect(postJson("https://example.test/hook", {})).resolves.toEqual({
      kind: "status",
      status: 429,
      retryAfterMs: 12_000,
    });
  });

  it("clamps Retry-After headers to the allowed range", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 429, headers: { "retry-after": "0.5" } }));
    await expect(postJson("https://example.test/hook", {})).resolves.toMatchObject({
      retryAfterMs: RETRY_AFTER_MIN_MS,
    });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 429, headers: { "retry-after": "999999" } }));
    await expect(postJson("https://example.test/hook", {})).resolves.toMatchObject({
      retryAfterMs: RETRY_AFTER_MAX_MS,
    });
  });

  it("parses an HTTP-date Retry-After header", async () => {
    const now = Date.UTC(2027, 0, 1, 12, 0, 0);
    vi.spyOn(Date, "now").mockReturnValue(now);
    const header = new Date(now + 30_000).toUTCString();
    fetchMock.mockResolvedValue(new Response(null, { status: 429, headers: { "retry-after": header } }));

    await expect(postJson("https://example.test/hook", {})).resolves.toMatchObject({
      retryAfterMs: 30_000,
    });
  });

  it("uses the JSON body retry_after when the header is missing", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ retry_after: 2.5, message: "rate limited" }, 429));

    const outcome = await postJson("https://example.test/hook", {});

    expect(outcome).toEqual({ kind: "status", status: 429, retryAfterMs: 2_500 });
    expect(JSON.stringify(outcome)).not.toContain("rate limited");
  });

  it("uses the larger of the header and JSON retry_after values", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ retry_after: 2 }, 429, { "retry-after": "5" }));
    await expect(postJson("https://example.test/hook", {})).resolves.toMatchObject({ retryAfterMs: 5_000 });

    fetchMock.mockResolvedValueOnce(jsonResponse({ retry_after: 4 }, 429, { "retry-after": "1" }));
    await expect(postJson("https://example.test/hook", {})).resolves.toMatchObject({ retryAfterMs: 4_000 });
  });

  it("clamps a tiny JSON retry_after to one second", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ retry_after: 0.25 }, 429));
    await expect(postJson("https://example.test/hook", {})).resolves.toMatchObject({
      retryAfterMs: RETRY_AFTER_MIN_MS,
    });
  });

  it("ignores malformed Retry-After header and JSON body values", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("not json", { status: 429, headers: { "retry-after": "soon" } }),
    );
    await expect(postJson("https://example.test/hook", {})).resolves.toEqual({
      kind: "status",
      status: 429,
      retryAfterMs: null,
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ retry_after: "5" }, 429));
    await expect(postJson("https://example.test/hook", {})).resolves.toMatchObject({ retryAfterMs: null });

    fetchMock.mockResolvedValueOnce(jsonResponse({ retry_after: -1 }, 429));
    await expect(postJson("https://example.test/hook", {})).resolves.toMatchObject({ retryAfterMs: null });
  });

  it("ignores an oversized 429 response body", async () => {
    const body = { retry_after: 5, padding: "x".repeat(20_000) };
    fetchMock.mockResolvedValue(jsonResponse(body, 429));

    await expect(postJson("https://example.test/hook", {})).resolves.toEqual({
      kind: "status",
      status: 429,
      retryAfterMs: null,
    });
  });
});

describe("parseRetryAfterHeader", () => {
  it.each([
    [null, 1_000_000, null],
    ["", 1_000_000, null],
    ["abc", 1_000_000, null],
    ["-5", 1_000_000, null],
    ["0", 1_000_000, RETRY_AFTER_MIN_MS],
    ["3", 1_000_000, 3_000],
    ["7200", 1_000_000, RETRY_AFTER_MAX_MS],
    [new Date(1_000_000 - 5_000).toUTCString(), 1_000_000, RETRY_AFTER_MIN_MS],
    [new Date(1_000_000 + 90_000).toUTCString(), 1_000_000, 90_000],
  ])("parses %j at %i", (value, now, expected) => {
    expect(parseRetryAfterHeader(value, now)).toBe(expected);
  });
});

describe("isTemporaryStatus", () => {
  it.each([
    [429, true],
    [500, true],
    [503, true],
    [400, false],
    [401, false],
    [403, false],
    [404, false],
    [410, false],
  ])("classifies %i as %s", (status, expected) => {
    expect(isTemporaryStatus(status)).toBe(expected);
  });
});
