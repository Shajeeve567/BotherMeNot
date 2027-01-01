import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Alert } from "../../src/types.js";
import {
  renderSlackMessage,
  slackSender,
  validateSlackTarget,
  validateSlackWebhookUrl,
} from "../../src/senders/slack.js";

const SLACK_URL = "https://hooks.slack.com/services/T00000000/B00000000/abcdefghijklmnop";

const alert: Alert = {
  urgency: "high",
  summary: "Build failed <now> & fast",
  reason: "It broke",
  eventType: "ci_run_succeeded",
  repo: "acme/web",
  title: "CI #12 <!channel>",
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

describe("renderSlackMessage", () => {
  it("renders urgency, escaped summary, title link, repo, event, and reason", () => {
    const message = renderSlackMessage(alert);
    const blocks = message.blocks as Array<{
      text?: { text?: string };
      elements?: Array<{ text?: string }>;
    }>;

    expect(message.text).toBe("🔴 High: Build failed &lt;now&gt; &amp; fast");
    expect(blocks[0]?.text?.text).toBe("*🔴 High* · Build failed &lt;now&gt; &amp; fast");
    expect(blocks[1]?.text?.text).toBe(
      "<https://github.com/acme/web/actions/runs/1|CI #12 &lt;!channel&gt;>",
    );
    expect(blocks[2]?.elements?.[0]?.text).toBe("acme/web · ci_run_succeeded");
    expect(blocks[2]?.elements?.[1]?.text).toBe("_Why:_ It broke");
    expect(JSON.stringify(message)).not.toContain("<!channel>");
  });

  it("renders a plain title when there is no URL and maps urgency labels", () => {
    for (const [urgency, label] of [
      ["high", "🔴 High"],
      ["medium", "🟠 Medium"],
      ["low", "🔵 Low"],
    ] as const) {
      const message = renderSlackMessage({ ...alert, urgency, url: null, title: "Plain title" });
      const blocks = message.blocks as Array<{ text?: { text?: string } }>;
      expect(message.text.startsWith(`${label}:`)).toBe(true);
      expect(blocks[1]?.text?.text).toBe("Plain title");
    }
  });
});

describe("slackSender", () => {
  it("validates webhook targets and reports availability", () => {
    const sender = slackSender;
    expect(sender.type).toBe("slack");
    expect(sender.availability()).toEqual({ available: true, reason: null });
    expect(sender.validateTarget({ config: {}, secret: SLACK_URL })).toBeNull();
    expect(sender.validateTarget({ config: {}, secret: `  ${SLACK_URL}  ` })).toBeNull();
    expect(sender.validateTarget({ config: {}, secret: null })).toContain("missing");
    expect(sender.validateTarget({ config: {}, secret: "https://example.test/hook" })).toContain(
      "Slack",
    );
    expect(validateSlackTarget({ config: {}, secret: SLACK_URL })).toBeNull();
    expect(validateSlackWebhookUrl(SLACK_URL)).toBeNull();
  });

  it("sends the rendered Slack message to a trimmed webhook URL", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const result = await slackSender.send({ config: {}, secret: ` ${SLACK_URL} ` }, alert);

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      SLACK_URL,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(renderSlackMessage(alert)),
        redirect: "error",
      }),
    );
  });

  it("refuses an invalid or missing saved webhook without making a request", async () => {
    const invalid = await slackSender.send({ config: {}, secret: "https://evil.test/hook" }, alert);
    const missing = await slackSender.send({ config: {}, secret: null }, alert);

    expect(invalid).toEqual({
      ok: false,
      permanent: true,
      reason: "The saved Slack webhook URL is not valid. Reconnect Slack.",
    });
    expect(missing).toEqual({
      ok: false,
      permanent: true,
      reason: "The saved Slack webhook URL is missing. Reconnect Slack.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a temporary failure for network errors", async () => {
    fetchMock.mockRejectedValue(new TypeError("network down"));

    await expect(slackSender.send({ config: {}, secret: SLACK_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: false,
      reason: "Couldn't reach Slack. Will try again.",
    });
  });

  it("carries the HTTP Retry-After delay on a 429 response", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ retry_after: 2.5 }, 429, { "retry-after": "4" }));

    await expect(slackSender.send({ config: {}, secret: SLACK_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: false,
      reason: "Slack is rate limiting messages. Will try again.",
      retryAfterMs: 4_000,
    });
  });

  it("omits retryAfterMs when a 429 response has no valid delay", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }));

    const result = await slackSender.send({ config: {}, secret: SLACK_URL }, alert);

    expect(result).toEqual({
      ok: false,
      permanent: false,
      reason: "Slack is rate limiting messages. Will try again.",
    });
    expect(result).not.toHaveProperty("retryAfterMs");
  });

  it("returns a temporary failure for server errors", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));

    await expect(slackSender.send({ config: {}, secret: SLACK_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: false,
      reason: "Slack had a temporary problem. Will try again.",
    });
  });

  it.each([403, 404, 410])("returns a permanent reconnect failure for HTTP %i", async (status) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));

    await expect(slackSender.send({ config: {}, secret: SLACK_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: true,
      reason: "Slack no longer accepts this webhook. It may have been removed; reconnect Slack.",
    });
  });

  it("returns a permanent rejection for other 4xx responses", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 400 }));

    await expect(slackSender.send({ config: {}, secret: SLACK_URL }, alert)).resolves.toEqual({
      ok: false,
      permanent: true,
      reason: "Slack rejected the message.",
    });
  });
});
