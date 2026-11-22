import type { SignalType } from "@bother-me-not/domain";
export type ChannelType = "slack";

export type Urgency = "high" | "medium" | "low";

export interface Alert {
  urgency: Urgency;
  summary: string; // the AI's one-line summary
  reason: string; // why the AI thought it was worth sending
  eventType: SignalType;
  repo: string; // "owner/name"
  title: string; // PR / issue / CI run title
  url: string | null; // link back to GitHub; null if the event had none
}

export type SendResult =
  | { ok: true }
  | { ok: false; permanent: boolean; reason: string };


export interface ChannelSender {
  type: ChannelType;
  validateSecret(secret: string): string | null;
  render(alert: Alert): unknown;
  send(secret: string, alert: Alert): Promise<SendResult>;
}
