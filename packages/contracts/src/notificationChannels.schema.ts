import { z } from "zod";

export const upsertNotificationChannelSchema = z.object({
  secret: z.string().trim().min(1).max(500),
  label: z.string().trim().max(80).nullable().optional(),
});

export type UpsertNotificationChannelBody = z.infer<typeof upsertNotificationChannelSchema>;