import type { ChannelSender, ChannelType } from "./types.js";
import { slackSender } from "./senders/slack.js";

// Record<ChannelType, …> makes adding "discord" to ChannelType a compile error here
// until a discordSender is written and listed.
const senders: Record<ChannelType, ChannelSender> = {
  slack: slackSender,
};

/**
 * The sender for a channel_type read from the database. That column is plain text, so an
 * unknown value is possible and returns undefined; the caller marks the delivery failed.
 */
export function getSender(type: string): ChannelSender | undefined {
  return Object.hasOwn(senders, type) ? senders[type as ChannelType] : undefined;
}
