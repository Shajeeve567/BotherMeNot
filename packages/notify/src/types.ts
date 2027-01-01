import type { NotificationChannelType } from "@bother-me-not/contracts";
import type { SignalType } from "@bother-me-not/domain";

export type ChannelType = NotificationChannelType;

export type Urgency = "high" | "medium" | "low";

export interface Alert {
  urgency: Urgency;
  summary: string;
  reason: string;
  eventType: SignalType;
  repo: string;
  title: string;
  url: string | null;
}

export interface ChannelTarget {
  config: unknown;
  secret: string | null;
}

export interface ChannelAvailability {
  available: boolean;
  reason: string | null;
}

export type SendResult =
  | { ok: true }
  | { ok: false; permanent: boolean; reason: string; retryAfterMs?: number };

export interface ChannelSender {
  type: ChannelType;
  availability(): ChannelAvailability;
  validateTarget(target: ChannelTarget): string | null;
  render(alert: Alert): unknown;
  send(target: ChannelTarget, alert: Alert): Promise<SendResult>;
}
