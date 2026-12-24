import { z } from "zod";

export const signalTypeSchema = z.enum([
  "issue_created",
  "issue_commented",
  "pr_opened",
  "pr_synchronized",
  "ci_run_failed",
  "ci_run_succeeded",
]);

export const signalPayloadSchema = z.object({
  repo: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  author: z.string(),
  url: z.string(),
  labels: z.array(z.string()),
});

export const signalSchema = z.object({
  source: z.literal("github"),
  externalId: z.string().min(1),
  type: signalTypeSchema,
  payload: signalPayloadSchema,
  rawPayload: z.unknown(),
});

export type SignalTypeValue = z.infer<typeof signalTypeSchema>;
export type SignalPayloadValue = z.infer<typeof signalPayloadSchema>;
export type NewSignalSchema = z.infer<typeof signalSchema>;
