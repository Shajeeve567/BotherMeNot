export type { ChannelType, ChannelTarget, ChannelAvailability, ChannelSender, SendResult, Urgency, Alert } from "./types.js";
export { getSender, listChannelCapabilities } from "./registry.js";
export { enqueueDelivery } from "./enqueue-notify.js";
export { buildAlert, testAlert, type AlertDecision, type AlertSignal } from "./alerts.js";
export {
  slackSender,
  validateSlackWebhookUrl,
  validateSlackTarget,
  renderSlackMessage,
  type SlackMessage,
} from "./senders/slack.js";
export {
  discordSender,
  validateDiscordTarget,
  renderDiscordMessage,
  type DiscordMessage,
  type DiscordEmbed,
  type DiscordEmbedField,
} from "./senders/discord.js";
export {
  emailSender,
  validateEmailTarget,
  renderEmailMessage,
  closeEmailTransporter,
  type EmailContent,
} from "./senders/email.js";
export {
  getEmailConfig,
  EMAIL_NOT_CONFIGURED_REASON,
  type EmailConfigResult,
  type EmailSmtpConfig,
} from "./email-config.js";
