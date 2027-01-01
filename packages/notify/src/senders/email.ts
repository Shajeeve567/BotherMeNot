import { createTransport } from "nodemailer";
import { emailChannelConfigSchema } from "@bother-me-not/contracts";
import { getEmailConfig, type EmailSmtpConfig } from "../email-config.js";
import type { Alert, ChannelSender, ChannelTarget, SendResult, Urgency } from "../types.js";

const SUBJECT_SUMMARY_MAX = 200;
const TARGET_INVALID_REASON = "This email channel's saved settings are invalid. Update it and try again.";
const CONNECT_TIMEOUT_MS = 10_000;
const GREETING_TIMEOUT_MS = 10_000;
const SOCKET_TIMEOUT_MS = 15_000;

const URGENCY_LABEL: Record<Urgency, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

const TRANSIENT_ERROR_CODES = new Set([
  "ECONNECTION",
  "ETIMEDOUT",
  "ESOCKET",
  "EDNS",
  "ECONNRESET",
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EAI_AGAIN",
  "EPIPE",
]);

const PERMANENT_ERROR_CODES = new Set(["EAUTH", "EENVELOPE", "EMESSAGE"]);

export interface EmailContent {
  subject: string;
  text: string;
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

export function validateEmailTarget(target: ChannelTarget): string | null {
  if (target.secret !== null) return TARGET_INVALID_REASON;
  return emailChannelConfigSchema.safeParse(target.config).success ? null : TARGET_INVALID_REASON;
}

export function renderEmailMessage(alert: Alert): EmailContent {
  const label = URGENCY_LABEL[alert.urgency];
  const summaryForSubject = alert.summary.replace(/\s+/g, " ").trim();
  const lines = [`${label}: ${alert.summary}`, "", alert.title];
  if (alert.url) lines.push(alert.url);
  lines.push(
    "",
    `Repository: ${alert.repo}`,
    `Event: ${alert.eventType}`,
    "",
    `Why: ${alert.reason.trim() || "No reason provided."}`,
  );

  return {
    subject: `[${label}] ${truncate(summaryForSubject, SUBJECT_SUMMARY_MAX)}`,
    text: lines.join("\n"),
  };
}

type MailTransporter = ReturnType<typeof createTransport>;
let cachedTransporter: { key: string; transporter: MailTransporter } | null = null;

function transporterKey(config: EmailSmtpConfig): string {
  return JSON.stringify([
    config.host,
    config.port,
    config.secure,
    config.auth?.user ?? null,
    config.auth?.pass ?? null,
  ]);
}

function getTransporter(config: EmailSmtpConfig): MailTransporter {
  const key = transporterKey(config);
  if (cachedTransporter?.key === key) return cachedTransporter.transporter;
  if (cachedTransporter) {
    cachedTransporter.transporter.close();
    cachedTransporter = null;
  }

  const transporter = createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    pool: true,
    maxConnections: 3,
    maxMessages: 50,
    connectionTimeout: CONNECT_TIMEOUT_MS,
    greetingTimeout: GREETING_TIMEOUT_MS,
    socketTimeout: SOCKET_TIMEOUT_MS,
    auth: config.auth ?? undefined,
  });
  cachedTransporter = { key, transporter };
  return transporter;
}

export function closeEmailTransporter(): void {
  if (!cachedTransporter) return;
  cachedTransporter.transporter.close();
  cachedTransporter = null;
}

function errorProperty(error: unknown, property: string): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  return (error as Record<string, unknown>)[property];
}

function classifyEmailError(error: unknown): SendResult {
  const smtpCode = errorProperty(error, "responseCode");
  if (typeof smtpCode === "number") {
    if (smtpCode >= 400 && smtpCode < 500) {
      return {
        ok: false,
        permanent: false,
        reason: "The email server had a temporary problem. Will try again.",
      };
    }
    if (smtpCode >= 500) {
      return {
        ok: false,
        permanent: true,
        reason: "The email server rejected this message. Check the sender and recipient settings.",
      };
    }
  }

  const code = errorProperty(error, "code");
  if (typeof code === "string" && TRANSIENT_ERROR_CODES.has(code)) {
    return { ok: false, permanent: false, reason: "Couldn't reach the email server. Will try again." };
  }
  if (typeof code === "string" && PERMANENT_ERROR_CODES.has(code)) {
    return {
      ok: false,
      permanent: true,
      reason: "The email server rejected this message. Check the sender and recipient settings.",
    };
  }
  return {
    ok: false,
    permanent: false,
    reason: "The email server had a temporary problem. Will try again.",
  };
}

export async function sendEmailMessage(target: ChannelTarget, alert: Alert): Promise<SendResult> {
  const problem = validateEmailTarget(target);
  if (problem) return { ok: false, permanent: true, reason: problem };

  const configResult = getEmailConfig();
  if (!configResult.ok) return { ok: false, permanent: true, reason: configResult.reason };

  const recipient = emailChannelConfigSchema.parse(target.config);
  const content = renderEmailMessage(alert);

  let transporter: MailTransporter;
  try {
    transporter = getTransporter(configResult.config);
  } catch {
    return {
      ok: false,
      permanent: true,
      reason: "Couldn't send the email. Check the email server settings.",
    };
  }

  try {
    await transporter.sendMail({
      from: configResult.config.from,
      to: recipient.to,
      subject: content.subject,
      text: content.text,
    });
    return { ok: true };
  } catch (error) {
    return classifyEmailError(error);
  }
}

export const emailSender: ChannelSender = {
  type: "email",
  availability: () => {
    const config = getEmailConfig();
    return config.ok
      ? { available: true, reason: null }
      : { available: false, reason: config.reason };
  },
  validateTarget: validateEmailTarget,
  render: renderEmailMessage,
  send: sendEmailMessage,
};
