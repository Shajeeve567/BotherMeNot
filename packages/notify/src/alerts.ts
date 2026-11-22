import type { SignalPayload, SignalType } from "@bother-me-not/domain";
import type { Alert, Urgency } from "./types.js";

/**
 * The parts of the AI's decision an alert needs. The engine's EvaluationResult has these
 * fields (and more), so it can be passed in directly without notify depending on contracts.
 */
export interface AlertDecision {
  urgency: Urgency;
  summary: string;
  reason: string;
}

/** Only what an alert needs from a signal; a database SignalRow fits this shape. */
export interface AlertSignal {
  type: SignalType;
  payload: SignalPayload;
}

const UNTITLED = "Untitled event";

/**
 * Turns a signal and the AI's decision into a platform-neutral Alert.
 * Neutral cleanup only (trimming, fallbacks). Platform limits such as message length
 * belong in each sender's render.
 */
export function buildAlert(signal: AlertSignal, decision: AlertDecision): Alert {
  const title = signal.payload.title.trim() || UNTITLED;
  const url = signal.payload.url.trim();

  return {
    urgency: decision.urgency,
    // a message with no headline is useless, so fall back to the event's own title
    summary: decision.summary.trim() || title,
    reason: decision.reason.trim(),
    eventType: signal.type,
    repo: signal.payload.repo.trim(),
    title,
    url: url || null,
  };
}

/** A fixed alert for the "Send test" button: exercises the real layout and delivery path. */
export function testAlert(): Alert {
  return {
    urgency: "low",
    summary: "Bother Me Not is connected ✅",
    reason: "This is a test message. Real alerts will look like this.",
    eventType: "ci_run_succeeded",
    repo: "bother-me-not",
    title: "Test notification",
    url: null,
  };
}
