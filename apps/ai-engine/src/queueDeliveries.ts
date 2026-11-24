import type { EvaluationResult } from "@bother-me-not/contracts";
import { deliveriesRepo, notificationChannelsRepo, type SignalRow } from "@bother-me-not/db";
import { enqueueDelivery } from "@bother-me-not/notify";

/**
 * Acts on the AI's decision: one delivery per channel of the project when deliver is true.
 * Safe to repeat: createPending returns the existing row and the job id blocks a second job.
 * Returns how many channels were queued.
 */
export async function queueDeliveries(signal: SignalRow, decision: EvaluationResult): Promise<number> {
  if (!decision.deliver) return 0;

  const channels = await notificationChannelsRepo.findPublicByProjectId(signal.projectId);
  for (const channel of channels) {
    const delivery = await deliveriesRepo.createPending({
      signalId: signal.id,
      projectId: signal.projectId,
      channelId: channel.id,
      channelType: channel.channelType,
    });
    await enqueueDelivery(delivery.id);
  }
  return channels.length;
}
