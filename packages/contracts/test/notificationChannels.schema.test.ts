import { describe, expect, it } from "vitest";
import {
  createEmailChannelSchema,
  createNotificationChannelSchema,
  createSlackChannelSchema,
  emailChannelConfigSchema,
  notificationChannelCapabilitySchema,
  notificationChannelTypeSchema,
  updateEmailChannelSchema,
  updateNotificationChannelSchemas,
  updateSlackChannelSchema,
  upsertNotificationChannelSchema,
  validateDiscordWebhookUrl,
  validateSlackWebhookUrl,
} from "../src/notificationChannels.schema.js";

const SLACK_URL = "https://hooks.slack.com/services/T00000000/B00000000/abcdefghijklmnop";
const DISCORD_URL = "https://discord.com/api/webhooks/123456789012345678/abcDEF_-123456";

describe("notification channel type and capability schemas", () => {
  it("accepts the supported channel types and rejects unknown ones", () => {
    for (const type of ["slack", "discord", "email"]) {
      expect(notificationChannelTypeSchema.parse(type)).toBe(type);
    }
    expect(notificationChannelTypeSchema.safeParse("telegram").success).toBe(false);
  });

  it("parses availability with a nullable reason", () => {
    expect(
      notificationChannelCapabilitySchema.parse({ type: "email", available: false, reason: "SMTP is not configured." }),
    ).toEqual({ type: "email", available: false, reason: "SMTP is not configured." });
    expect(notificationChannelCapabilitySchema.parse({ type: "slack", available: true, reason: null }).reason).toBeNull();
  });
});

describe("slack webhook validation", () => {
  it("accepts a Slack incoming webhook URL, including surrounding whitespace", () => {
    expect(validateSlackWebhookUrl(SLACK_URL)).toBeNull();
    expect(validateSlackWebhookUrl(`  ${SLACK_URL}  `)).toBeNull();
  });

  it.each([
    ["", "Paste your Slack webhook URL"],
    ["not a url", "That isn't a valid URL."],
    ["http://hooks.slack.com/services/T/B/token", "The URL must start with https://."],
    ["https://hooks.slack.com.evil.test/services/T/B/token", "Use the webhook URL Slack gives you"],
    ["https://user:pass@hooks.slack.com/services/T/B/token", "Use the webhook URL Slack gives you"],
    ["https://hooks.slack.com/services/T/B/token?x=1", "Remove anything after the webhook path."],
    ["https://hooks.slack.com/services/T/B/token#frag", "Remove anything after the webhook path."],
    ["https://hooks.slack.com/services/T/B", "That URL isn't a Slack incoming webhook."],
    ["https://hooks.slack.com/services/T/B/token/extra", "That URL isn't a Slack incoming webhook."],
    ["https://hooks.slack.com/other/T/B/token", "That URL isn't a Slack incoming webhook."],
  ])("rejects %j", (input, message) => {
    expect(validateSlackWebhookUrl(input)).toContain(message);
  });
});

describe("discord webhook validation", () => {
  it("accepts a Discord webhook URL, including surrounding whitespace", () => {
    expect(validateDiscordWebhookUrl(DISCORD_URL)).toBeNull();
    expect(validateDiscordWebhookUrl(`  ${DISCORD_URL}  `)).toBeNull();
  });

  it.each([
    ["", "Paste your Discord webhook URL"],
    ["not a url", "That isn't a valid URL."],
    ["http://discord.com/api/webhooks/123456789/abcdef", "The URL must start with https://."],
    ["https://discord.com.evil.test/api/webhooks/123456789/abcdef", "That URL isn't a Discord webhook."],
    ["https://discordapp.com/api/webhooks/123456789/abcdef", "That URL isn't a Discord webhook."],
    ["https://user:pass@discord.com/api/webhooks/123456789/abcdef", "Remove the username and password"],
    ["https://discord.com/api/webhooks/123456789/abcdef?wait=true", "Remove anything after the webhook path."],
    ["https://discord.com/api/webhooks/123456789/abcdef#frag", "Remove anything after the webhook path."],
    ["https://discord.com/api/webhooks/123/abcdef", "That URL isn't a Discord webhook."],
    ["https://discord.com/api/webhooks/abc/abcdef", "That URL isn't a Discord webhook."],
    ["https://discord.com/api/webhooks/123456789/", "That URL isn't a Discord webhook."],
    ["https://discord.com/api/webhooks/123456789/abcdef/extra", "That URL isn't a Discord webhook."],
    ["https://discord.com/api/webhooks/123456789/abc$def", "That URL isn't a Discord webhook."],
    ["https://discord.com/other/123456789/abcdef", "That URL isn't a Discord webhook."],
  ])("rejects %j", (input, message) => {
    expect(validateDiscordWebhookUrl(input)).toContain(message);
  });
});

describe("createNotificationChannelSchema", () => {
  it("parses and trims a Slack channel", () => {
    expect(
      createSlackChannelSchema.parse({ type: "slack", secret: ` ${SLACK_URL} `, label: " #alerts " }),
    ).toEqual({ type: "slack", secret: SLACK_URL, label: "#alerts" });
  });

  it("allows an omitted or null label", () => {
    expect(createSlackChannelSchema.parse({ type: "slack", secret: SLACK_URL })).toEqual({
      type: "slack",
      secret: SLACK_URL,
    });
    expect(createSlackChannelSchema.parse({ type: "slack", secret: SLACK_URL, label: null }).label).toBeNull();
  });

  it("parses a Discord channel", () => {
    expect(
      createNotificationChannelSchema.parse({ type: "discord", secret: DISCORD_URL, label: "Engineering" }),
    ).toEqual({ type: "discord", secret: DISCORD_URL, label: "Engineering" });
  });

  it("parses an email channel and trims the recipient", () => {
    expect(
      createNotificationChannelSchema.parse({
        type: "email",
        config: { to: "  alerts@example.com  " },
        label: "On-call",
      }),
    ).toEqual({ type: "email", config: { to: "alerts@example.com" }, label: "On-call" });
  });

  it("rejects an unknown channel type", () => {
    expect(createNotificationChannelSchema.safeParse({ type: "telegram", secret: "x" }).success).toBe(false);
  });

  it.each(["", "not-an-email", "a@b", "two@example.com, three@example.com", "a b@example.com", `${"a".repeat(250)}@example.com`])(
    "rejects invalid email recipient %j",
    (to) => {
      expect(createEmailChannelSchema.safeParse({ type: "email", config: { to } }).success).toBe(false);
    },
  );

  it("rejects missing or extra email config fields", () => {
    expect(createEmailChannelSchema.safeParse({ type: "email", config: {} }).success).toBe(false);
    expect(emailChannelConfigSchema.safeParse({ to: "a@example.com", cc: "b@example.com" }).success).toBe(false);
  });

  it("rejects fields that belong to another channel type", () => {
    expect(
      createEmailChannelSchema.safeParse({ type: "email", config: { to: "a@example.com" }, secret: SLACK_URL }).success,
    ).toBe(false);
    expect(
      createSlackChannelSchema.safeParse({ type: "slack", secret: SLACK_URL, config: { to: "a@example.com" } }).success,
    ).toBe(false);
  });

  it("rejects labels over 80 characters", () => {
    expect(
      createSlackChannelSchema.safeParse({ type: "slack", secret: SLACK_URL, label: "x".repeat(81) }).success,
    ).toBe(false);
  });
});

describe("update channel schemas", () => {
  it("allows label-only, secret-only, and combined Slack updates", () => {
    expect(updateSlackChannelSchema.parse({ label: " #alerts " })).toEqual({ label: "#alerts" });
    expect(updateSlackChannelSchema.parse({ secret: ` ${SLACK_URL} ` })).toEqual({ secret: SLACK_URL });
    expect(updateSlackChannelSchema.parse({ label: null, secret: SLACK_URL })).toEqual({
      label: null,
      secret: SLACK_URL,
    });
  });

  it("rejects an empty Slack update and invalid secrets", () => {
    expect(updateSlackChannelSchema.safeParse({}).success).toBe(false);
    expect(updateSlackChannelSchema.safeParse({ secret: "http://hooks.slack.com/services/T/B/x" }).success).toBe(false);
  });

  it("allows label-only and config updates for email, rejecting empty updates", () => {
    expect(updateEmailChannelSchema.parse({ label: "Team" })).toEqual({ label: "Team" });
    expect(updateEmailChannelSchema.parse({ config: { to: " team@example.com " } })).toEqual({
      config: { to: "team@example.com" },
    });
    expect(updateEmailChannelSchema.safeParse({}).success).toBe(false);
    expect(updateEmailChannelSchema.safeParse({ config: { to: "bad" } }).success).toBe(false);
    expect(updateEmailChannelSchema.safeParse({ secret: SLACK_URL }).success).toBe(false);
  });

  it("selects the update schema by channel type", () => {
    expect(updateNotificationChannelSchemas.slack.parse({ label: "Slack" })).toEqual({ label: "Slack" });
    expect(updateNotificationChannelSchemas.discord.parse({ secret: DISCORD_URL })).toEqual({ secret: DISCORD_URL });
    expect(updateNotificationChannelSchemas.email.parse({ label: "Email" })).toEqual({ label: "Email" });
  });
});

describe("legacy upsertNotificationChannelSchema", () => {
  it("keeps accepting the existing Slack form shape while routes migrate", () => {
    expect(upsertNotificationChannelSchema.parse({ secret: ` ${SLACK_URL} `, label: " #alerts " })).toEqual({
      secret: SLACK_URL,
      label: "#alerts",
    });
  });
});
