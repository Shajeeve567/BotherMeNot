import type { NotificationChannelCapability } from "@bother-me-not/contracts";
import type { ChannelSender, ChannelType } from "./types.js";
import { discordSender } from "./senders/discord.js";
import { emailSender } from "./senders/email.js";
import { slackSender } from "./senders/slack.js";

const senders = {
  slack: slackSender,
  discord: discordSender,
  email: emailSender,
} satisfies Record<ChannelType, ChannelSender>;

export function getSender(type: string): ChannelSender | undefined {
  return Object.hasOwn(senders, type) ? senders[type as ChannelType] : undefined;
}

export function listChannelCapabilities(): NotificationChannelCapability[] {
  return (Object.keys(senders) as ChannelType[]).map((type) => ({
    type,
    ...senders[type].availability(),
  }));
}
