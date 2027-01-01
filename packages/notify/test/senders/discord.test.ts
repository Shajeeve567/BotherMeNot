import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Alert } from "../../src/types.js";
import {
  discordSender,
  renderDiscordMessage,
  validateDiscordTarget,
} from "../../src/senders/discord.js";

const DISCORD_URL = "https://discord.com/api/webhooks/123456789012345678/abcDEF_-123456";

const alert: Alert = {
  urgency: "high",
  summary: "Build failed on main",
  reason: "The deploy workflow exited with code 1.",
  eventType: "ci_run_succeeded",
  repo: "acme/web",
  title: "CI #12 failed",
  url: "https://github.com/acme/web/actions/runs/1",
};

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status: number, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("renderDiscordMessage", () => {
  it("renders an embed with allowed_mentions disabled", () => {
    const message = renderDiscordMessage(alert);

    expect(message).toEqual({
      embeds: [
        {
          title: "CI #12 failed",
          url: "https://github.com/acme/web/actions/runs/1",
          description: "Build failed on main",
          color: 0xe5484d,
          fields: [{ name: "Why", value: "The deploy workflow exited with code 1." }],
          footer: { text: "acme/web · ci_run_succeeded" },
        },
      ],
      allowed_mentions: { parse: [] },
    });
  });

  it("maps urgency colors and omits invalid or missing URLs", () => {
    expect(renderDiscordMessage({ ...alert, urgency: "high" }).embeds[0]?.color).toBe(0xe5484d);
    expect(renderDiscordMessage({ ...alert, urgency: "medium" }).embeds[0]?.color).toBe(0xf0a020);
    expect(renderDiscordMessage({ ...alert, urgency: "low" }).embeds[0]?.color).toBe(0x3b82f6);

    expect(renderDiscordMessage({ ...alert, url: null }).embeds[0]).not.toHaveProperty("url");
    expect(renderDiscordMessage({ ...alert, url: "javascript:alert(1)" }).embeds[0]).not.toHaveProperty(
      "url",
    );
    expect(renderDiscordMessage({ ...alert, url: "not a url" }).embeds[0]).not.toHaveProperty("url");
  });

  it("uses a fallback for an empty reason", () => {
    const message = renderDiscordMessage({ ...alert, reason: "   " });
    expect(message.embeds[0]?.fields[0]?.value).toBe("No reason provided.");
  });

  it("truncates long fields within Discord limits and the embed size budget", () => {
    const message = renderDiscordMessage({
      ...alert,
      title: "T".repeat(300),
      summary: "S".repeat(5_000),
      reason: "R".repeat(2_000),
      repo: "acme/web",
    });
    const embed = message.embeds[0];

    expect(embed?.title.length).toBe(256);
    expect(embed?.title.endsWith("…")).toBe(true);
    expect(embed?.description.length).toBe(3_500);
    expect(embed?.description.endsWith("…")).toBe(true);
    expect(embed?.fields[0]?.value.length).toBe(1_024);
    expect(embed?.fields[0]?.value.endsWith("…")).toBe(true);

    const totalLength =
      (embed?.title.length ?? 0) +
      (embed?.description.length ?? 0) +
      (embed?.fields[0]?.name.length ?? 0) +
      (embed?.fields[0]?.value.length ?? 0) +
      (embed?.footer.text.length ?? 0);
    expect(totalLength).toBeLessThanOrEqual(6_000);
  });
});

describe("discordSender", () => {
  it("validates webhook targets and reports availability", () => {
    expect(discordSender.type).toBe("discord");
    expect(discordSender.availability()).toEqual({ available: true, reason: null });
    expect(discordSender.validateTarget({ config: {}, secret: DISCORD_URL })).toBeNull();
    expect(discordSender.validateTarget({ config: {}, secret: ` ${DISCORD_URL} ` })).toBeNull();
    expect(discordSender.validateTarget({ config: {}, secret: null })).toContain("missing");
    expect(discordSender.validateTarget({ config: {}, secret: "https://example.test/hook" })).toContain(
      "Discord",
    );
    expect(validateDiscordTarget({ config: {}, secret: DISCORD_URL })).toBeNull();
  });

  it("sends the rendered Discord message to a trimmed webhook URL", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const result = await discordSender.send({ config: {}, secret: ` ${DISCORD_URL} ` }, alert);

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      DISCORD_URL,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(renderDiscordMessage(alert)),
        redirect: "error",
      }),
    );
  });

  it("refuses an invalid or missing saved webhook without making a request", async () => {
    const invalid = await discordSender.send({ config: {}, secret: "https://evil.test/hook" }, alert);
    const missing = await discordSender.send({ config: {}, secret: null }, alert);

    expect(invalid).toEqual({
      ok: false,
      permanent: true,
      reason: "The saved Discord webhook URL is not valid. Reconnect Discord.",
    });
    expect(missing).toEqual({
      ok: false,
      permanent: true,
      reason: "The saved Discord webhook URL is missing. Reconnect Discord.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a temporary failure for network errors", async () => {
    fetchMock.mockRejectedValue(new TypeError("network down"));

    await expect(discordSender.send({ config: {}, secret: DISCORD_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: false,
      reason: "Couldn't reach Discord. Will try again.",
    });
  });

  it("carries the HTTP Retry-After delay on a 429 response", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ retry_after: 0.75 }, 429, { "retry-after": "3" }));

    await expect(discordSender.send({ config: {}, secret: DISCORD_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: false,
      reason: "Discord is rate limiting messages. Will try again.",
      retryAfterMs: 3_000,
    });
  });

  it("clamps a JSON-only retry_after on a 429 response", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ retry_after: 0.25 }, 429));

    await expect(discordSender.send({ config: {}, secret: DISCORD_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: false,
      reason: "Discord is rate limiting messages. Will try again.",
      retryAfterMs: 1_000,
    });
  });

  it("returns a temporary failure for server errors", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));

    await expect(discordSender.send({ config: {}, secret: DISCORD_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: false,
      reason: "Discord had a temporary problem. Will try again.",
    });
  });

  it.each([401, 403, 404, 410])("returns a permanent reconnect failure for HTTP %i", async (status) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));

    await expect(discordSender.send({ config: {}, secret: DISCORD_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: true,
      reason: "Discord no longer accepts this webhook. It may have been removed; reconnect Discord.",
    });
  });

  it("returns a permanent rejection for other 4xx responses", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 400 }));

    await expect(discordSender.send({ config: {}, secret: DISCORD_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: true,
      reason: "Discord rejected the message.",
    });
  });
});
