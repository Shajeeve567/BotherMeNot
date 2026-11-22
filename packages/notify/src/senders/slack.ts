import type { Alert, ChannelSender, SendResult, Urgency } from "../types.js";
import { isTemporaryStatus, postJson } from "../http.js";

const SLACK_WEBHOOK_HOST = "hooks.slack.com";
const HELP = "Use the webhook URL Slack gives you, starting with https://hooks.slack.com/services/";

/**
 * Checks that a secret is a Slack incoming webhook URL before it is saved.
 * Returns a user-friendly error message, or null if the URL is fine.
 *
 * The host must match exactly: the server will POST to this URL, so anything looser would let
 * a user point it at internal addresses (SSRF).
 */
export function validateSlackWebhookUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return "Paste your Slack webhook URL";

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return `That isn't a valid URL. ${HELP}`;
  }

  if (url.protocol !== "https:") return `The URL must start with https://. ${HELP}`;

  if (url.username || url.password) return HELP;

  if (url.hostname !== SLACK_WEBHOOK_HOST) return HELP;

  // a real webhook has no query or fragment; extra parts usually mean a bad paste
  if (url.search || url.hash) return `Remove anything after the webhook path. ${HELP}`;

  // /services/<team>/<bot>/<token>: check the shape, not the exact ID format,
  // so a change in Slack's ID style doesn't lock users out
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== "services" || parts.length !== 4) {
    return `That URL isn't a Slack incoming webhook. ${HELP}`;
  }

  return null;
}

// ---------------------------------------------------------------------------
// render: Alert → Slack message body (Block Kit). Pure, no network.
// ---------------------------------------------------------------------------

const URGENCY_LABEL: Record<Urgency, string> = {
  high: "🔴 High",
  medium: "🟠 Medium",
  low: "🔵 Low",
};

/**
 * Slack's mrkdwn treats &, < and > as control characters (<url|text> is a link).
 * Escaping them stops a PR title like "<!channel>" from pinging everyone.
 */
function escapeMrkdwn(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface SlackMessage {
  text: string; // shown in notifications and by clients that can't draw blocks
  blocks: unknown[];
}

export function renderSlackMessage(alert: Alert): SlackMessage {
  const summary = escapeMrkdwn(alert.summary);
  const title = escapeMrkdwn(alert.title);
  const titleLine = alert.url ? `<${alert.url}|${title}>` : title;

  return {
    text: `${URGENCY_LABEL[alert.urgency]}: ${summary}`,
    blocks: [
      {
        type: "section",
        text: { type: "mrkdwn", text: `*${URGENCY_LABEL[alert.urgency]}* · ${summary}` },
      },
      {
        type: "section",
        text: { type: "mrkdwn", text: titleLine },
      },
      {
        type: "context",
        elements: [
          { type: "mrkdwn", text: `${escapeMrkdwn(alert.repo)} · ${alert.eventType}` },
          { type: "mrkdwn", text: `_Why:_ ${escapeMrkdwn(alert.reason)}` },
        ],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// send: POST the rendered message and turn Slack's answer into a SendResult.
// Reasons are fixed text: never Slack's response body, never the webhook URL.
// ---------------------------------------------------------------------------

export async function sendSlackMessage(webhookUrl: string, alert: Alert): Promise<SendResult> {
  // Checked again here, not only on save: cheap, and the worker must never POST elsewhere.
  if (validateSlackWebhookUrl(webhookUrl) !== null) {
    return { ok: false, permanent: true, reason: "The saved Slack webhook URL is not valid. Reconnect Slack." };
  }

  const outcome = await postJson(webhookUrl.trim(), renderSlackMessage(alert));

  if (outcome.kind === "ok") return { ok: true };

  if (outcome.kind === "network") {
    return { ok: false, permanent: false, reason: "Couldn't reach Slack. Will try again." };
  }

  const { status } = outcome;
  if (status === 429) {
    return { ok: false, permanent: false, reason: "Slack is rate limiting messages. Will try again." };
  }
  if (isTemporaryStatus(status)) {
    return { ok: false, permanent: false, reason: "Slack had a temporary problem. Will try again." };
  }
  if (status === 403 || status === 404 || status === 410) {
    return {
      ok: false,
      permanent: true,
      reason: "Slack no longer accepts this webhook. It may have been removed; reconnect Slack.",
    };
  }
  // 400 and anything else: retrying the same message won't change Slack's answer
  return { ok: false, permanent: true, reason: "Slack rejected the message." };
}

export const slackSender: ChannelSender = {
  type: "slack",
  validateSecret: validateSlackWebhookUrl,
  render: renderSlackMessage,
  send: sendSlackMessage,
};
