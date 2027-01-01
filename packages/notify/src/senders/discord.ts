import { validateDiscordWebhookUrl } from "@bother-me-not/contracts";
import type { Alert, ChannelSender, ChannelTarget, SendResult, Urgency } from "../types.js";
import { isTemporaryStatus, postJson } from "../http.js";

const TITLE_MAX = 256;
const DESCRIPTION_MAX = 3500;
const REASON_MAX = 1024;
const FOOTER_MAX = 1000;

const URGENCY_COLOR: Record<Urgency, number> = {
  high: 0xe5484d,
  medium: 0xf0a020,
  low: 0x3b82f6,
};

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

function safeHttpUrl(value: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export interface DiscordEmbedField {
  name: string;
  value: string;
}

export interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
  fields: DiscordEmbedField[];
  footer: { text: string };
  url?: string;
}

export interface DiscordMessage {
  embeds: DiscordEmbed[];
  allowed_mentions: { parse: [] };
}

export function renderDiscordMessage(alert: Alert): DiscordMessage {
  const url = safeHttpUrl(alert.url);
  const embed: DiscordEmbed = {
    title: truncate(alert.title, TITLE_MAX),
    description: truncate(alert.summary, DESCRIPTION_MAX),
    color: URGENCY_COLOR[alert.urgency],
    fields: [
      {
        name: "Why",
        value: truncate(alert.reason.trim() || "No reason provided.", REASON_MAX),
      },
    ],
    footer: { text: truncate(`${alert.repo} · ${alert.eventType}`, FOOTER_MAX) },
  };
  if (url) embed.url = url;
  return { embeds: [embed], allowed_mentions: { parse: [] } };
}

export function validateDiscordTarget(target: ChannelTarget): string | null {
  if (target.secret === null) return "The saved Discord webhook URL is missing. Reconnect Discord.";
  return validateDiscordWebhookUrl(target.secret);
}

export async function sendDiscordMessage(webhookUrl: string, alert: Alert): Promise<SendResult> {
  if (validateDiscordWebhookUrl(webhookUrl) !== null) {
    return {
      ok: false,
      permanent: true,
      reason: "The saved Discord webhook URL is not valid. Reconnect Discord.",
    };
  }

  const outcome = await postJson(webhookUrl.trim(), renderDiscordMessage(alert));

  if (outcome.kind === "ok") return { ok: true };

  if (outcome.kind === "network") {
    return { ok: false, permanent: false, reason: "Couldn't reach Discord. Will try again." };
  }

  const { status, retryAfterMs } = outcome;
  const retry = retryAfterMs === null ? {} : { retryAfterMs };

  if (status === 429) {
    return {
      ok: false,
      permanent: false,
      reason: "Discord is rate limiting messages. Will try again.",
      ...retry,
    };
  }
  if (isTemporaryStatus(status)) {
    return {
      ok: false,
      permanent: false,
      reason: "Discord had a temporary problem. Will try again.",
      ...retry,
    };
  }
  if (status === 401 || status === 403 || status === 404 || status === 410) {
    return {
      ok: false,
      permanent: true,
      reason: "Discord no longer accepts this webhook. It may have been removed; reconnect Discord.",
    };
  }
  return { ok: false, permanent: true, reason: "Discord rejected the message." };
}

export const discordSender: ChannelSender = {
  type: "discord",
  availability: () => ({ available: true, reason: null }),
  validateTarget: validateDiscordTarget,
  render: renderDiscordMessage,
  send: async (target, alert) => {
    if (target.secret === null) {
      return {
        ok: false,
        permanent: true,
        reason: "The saved Discord webhook URL is missing. Reconnect Discord.",
      };
    }
    return sendDiscordMessage(target.secret, alert);
  },
};
