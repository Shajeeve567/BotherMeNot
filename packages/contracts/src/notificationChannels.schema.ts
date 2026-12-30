import { z } from "zod";

const WEBHOOK_URL_MAX_LENGTH = 500;
const SLACK_WEBHOOK_HOST = "hooks.slack.com";
const SLACK_HELP = "Use the webhook URL Slack gives you, starting with https://hooks.slack.com/services/";
const DISCORD_WEBHOOK_HOST = "discord.com";
const DISCORD_HELP = "Use the webhook URL Discord gives you, starting with https://discord.com/api/webhooks/";

export function validateSlackWebhookUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return "Paste your Slack webhook URL";

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return `That isn't a valid URL. ${SLACK_HELP}`;
  }

  if (url.protocol !== "https:") return `The URL must start with https://. ${SLACK_HELP}`;
  if (url.username || url.password) return SLACK_HELP;
  if (url.hostname !== SLACK_WEBHOOK_HOST) return SLACK_HELP;
  if (url.search || url.hash) return `Remove anything after the webhook path. ${SLACK_HELP}`;

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== "services" || parts.length !== 4) {
    return `That URL isn't a Slack incoming webhook. ${SLACK_HELP}`;
  }

  return null;
}

export function validateDiscordWebhookUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return "Paste your Discord webhook URL";

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return `That isn't a valid URL. ${DISCORD_HELP}`;
  }

  if (url.protocol !== "https:") return `The URL must start with https://. ${DISCORD_HELP}`;
  if (url.username || url.password) return `Remove the username and password from the webhook URL. ${DISCORD_HELP}`;
  if (url.hostname !== DISCORD_WEBHOOK_HOST) return `That URL isn't a Discord webhook. ${DISCORD_HELP}`;
  if (url.search || url.hash) return `Remove anything after the webhook path. ${DISCORD_HELP}`;

  const parts = url.pathname.split("/").filter(Boolean);
  if (
    parts.length !== 4 ||
    parts[0] !== "api" ||
    parts[1] !== "webhooks" ||
    !/^\d{5,25}$/.test(parts[2] ?? "") ||
    !/^[A-Za-z0-9._-]{1,200}$/.test(parts[3] ?? "")
  ) {
    return `That URL isn't a Discord webhook. ${DISCORD_HELP}`;
  }

  return null;
}

function webhookUrlSchema(validate: (value: string) => string | null) {
  return z.string().trim().superRefine((value, ctx) => {
    if (value.length > WEBHOOK_URL_MAX_LENGTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Webhook URLs are at most ${WEBHOOK_URL_MAX_LENGTH} characters.`,
      });
      return;
    }

    const problem = validate(value);
    if (problem) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
    }
  });
}

export const notificationChannelTypeSchema = z.enum(["slack", "discord", "email"]);
export type NotificationChannelType = z.infer<typeof notificationChannelTypeSchema>;

export const notificationChannelLabelSchema = z
  .string()
  .trim()
  .max(80, "Keep the label to 80 characters or fewer.")
  .nullable();

export const slackWebhookUrlSchema = webhookUrlSchema(validateSlackWebhookUrl);
export const discordWebhookUrlSchema = webhookUrlSchema(validateDiscordWebhookUrl);

export const emailRecipientSchema = z
  .string()
  .trim()
  .min(1, "Enter an email address.")
  .max(254, "Email addresses are at most 254 characters.")
  .email("Enter a valid email address.");

export const emailChannelConfigSchema = z.object({ to: emailRecipientSchema }).strict();
export type EmailChannelConfig = z.infer<typeof emailChannelConfigSchema>;

const optionalLabel = notificationChannelLabelSchema.optional();

export const createSlackChannelSchema = z
  .object({
    type: z.literal("slack"),
    secret: slackWebhookUrlSchema,
    label: optionalLabel,
  })
  .strict();

export const createDiscordChannelSchema = z
  .object({
    type: z.literal("discord"),
    secret: discordWebhookUrlSchema,
    label: optionalLabel,
  })
  .strict();

export const createEmailChannelSchema = z
  .object({
    type: z.literal("email"),
    config: emailChannelConfigSchema,
    label: optionalLabel,
  })
  .strict();

export const createNotificationChannelSchema = z.discriminatedUnion("type", [
  createSlackChannelSchema,
  createDiscordChannelSchema,
  createEmailChannelSchema,
]);

export type CreateSlackChannelBody = z.infer<typeof createSlackChannelSchema>;
export type CreateDiscordChannelBody = z.infer<typeof createDiscordChannelSchema>;
export type CreateEmailChannelBody = z.infer<typeof createEmailChannelSchema>;
export type CreateNotificationChannelBody = z.infer<typeof createNotificationChannelSchema>;

export const updateSlackChannelSchema = z
  .object({
    label: optionalLabel,
    secret: slackWebhookUrlSchema.optional(),
  })
  .strict()
  .refine((body) => body.label !== undefined || body.secret !== undefined, {
    message: "Change the label or enter a new webhook URL.",
  });

export const updateDiscordChannelSchema = z
  .object({
    label: optionalLabel,
    secret: discordWebhookUrlSchema.optional(),
  })
  .strict()
  .refine((body) => body.label !== undefined || body.secret !== undefined, {
    message: "Change the label or enter a new webhook URL.",
  });

export const updateEmailChannelSchema = z
  .object({
    label: optionalLabel,
    config: emailChannelConfigSchema.optional(),
  })
  .strict()
  .refine((body) => body.label !== undefined || body.config !== undefined, {
    message: "Change the label or enter a new email address.",
  });

export const updateNotificationChannelSchemas = {
  slack: updateSlackChannelSchema,
  discord: updateDiscordChannelSchema,
  email: updateEmailChannelSchema,
} as const;

export type UpdateSlackChannelBody = z.infer<typeof updateSlackChannelSchema>;
export type UpdateDiscordChannelBody = z.infer<typeof updateDiscordChannelSchema>;
export type UpdateEmailChannelBody = z.infer<typeof updateEmailChannelSchema>;
export type UpdateNotificationChannelBody =
  | UpdateSlackChannelBody
  | UpdateDiscordChannelBody
  | UpdateEmailChannelBody;

export const notificationChannelCapabilitySchema = z.object({
  type: notificationChannelTypeSchema,
  available: z.boolean(),
  reason: z.string().nullable(),
});

export type NotificationChannelCapability = z.infer<typeof notificationChannelCapabilitySchema>;

export const upsertNotificationChannelSchema = z.object({
  secret: z.string().trim().min(1).max(WEBHOOK_URL_MAX_LENGTH),
  label: z.string().trim().max(80).nullable().optional(),
});

export type UpsertNotificationChannelBody = z.infer<typeof upsertNotificationChannelSchema>;
