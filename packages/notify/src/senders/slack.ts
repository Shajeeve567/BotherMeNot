import { validateSlackWebhookUrl } from "@bother-me-not/contracts";
import type { Alert, ChannelSender, ChannelTarget, SendResult, Urgency } from "../types.js";
import { isTemporaryStatus, postJson } from "../http.js";

export { validateSlackWebhookUrl };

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

  const { status, retryAfterMs } = outcome;
  const retry = retryAfterMs === null ? {} : { retryAfterMs };
  if (status === 429) {
    return {
      ok: false,
      permanent: false,
      reason: "Slack is rate limiting messages. Will try again.",
      ...retry,
    };
  }
  if (isTemporaryStatus(status)) {
    return {
      ok: false,
      permanent: false,
      reason: "Slack had a temporary problem. Will try again.",
      ...retry,
    };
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

export function validateSlackTarget(target: ChannelTarget): string | null {
  if (target.secret === null) return "The saved Slack webhook URL is missing. Reconnect Slack.";
  return validateSlackWebhookUrl(target.secret);
}

export const slackSender: ChannelSender = {
  type: "slack",
  availability: () => ({ available: true, reason: null }),
  validateTarget: validateSlackTarget,
  render: renderSlackMessage,
  send: async (target, alert) => {
    if (target.secret === null) {
      return {
        ok: false,
        permanent: true,
        reason: "The saved Slack webhook URL is missing. Reconnect Slack.",
      };
    }
    return sendSlackMessage(target.secret, alert);
  },
};
