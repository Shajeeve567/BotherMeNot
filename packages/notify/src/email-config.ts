import { emailRecipientSchema } from "@bother-me-not/contracts";

export const EMAIL_NOT_CONFIGURED_REASON = "Email isn't configured on this server.";

export interface EmailSmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  auth: { user: string; pass: string } | null;
  from: string;
}

export type EmailConfigResult =
  | { ok: true; config: EmailSmtpConfig }
  | { ok: false; reason: string };

function parseSecure(value: string): boolean | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === "false" || normalized === "0" || normalized === "no") return false;
  if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
  return null;
}

export function getEmailConfig(env: NodeJS.ProcessEnv = process.env): EmailConfigResult {
  const fail: EmailConfigResult = { ok: false, reason: EMAIL_NOT_CONFIGURED_REASON };

  const host = env.SMTP_HOST?.trim() ?? "";
  const from = env.SMTP_FROM?.trim() ?? "";
  const portRaw = env.SMTP_PORT?.trim() || "587";
  const secure = parseSecure(env.SMTP_SECURE ?? "");
  const userName = env.SMTP_USER?.trim() ?? "";
  const password = env.SMTP_PASSWORD ?? "";
  const hasUser = userName.length > 0;
  const hasPassword = password.length > 0;
  const port = /^\d{1,5}$/.test(portRaw) ? Number(portRaw) : Number.NaN;

  if (!host || host.length > 253 || /[\s/?#]/.test(host)) return fail;
  if (!emailRecipientSchema.safeParse(from).success) return fail;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) return fail;
  if (secure === null) return fail;
  if (hasUser !== hasPassword) return fail;

  return {
    ok: true,
    config: {
      host,
      port,
      secure,
      auth: hasUser ? { user: userName, pass: password } : null,
      from,
    },
  };
}
