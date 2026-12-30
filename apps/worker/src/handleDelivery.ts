import { UnrecoverableError, type Job } from "bullmq";
import type { ProcessNotificationJobData } from "@bother-me-not/contracts";
import { evaluationResultSchema } from "@bother-me-not/contracts";
import { deliveriesRepo, notificationChannelsRepo } from "@bother-me-not/db";
import { signalsRepo } from "@bother-me-not/db";
import { getSender } from "@bother-me-not/notify";
import { buildAlert } from "@bother-me-not/notify";
import type { SignalType, SignalPayload } from "@bother-me-not/domain";
import { DELIVERY_ATTEMPTS } from "@bother-me-not/queue";


export async function handleDelivery(job: Job<ProcessNotificationJobData>): Promise<void> {
    const { deliveryId } = job.data;

    async function fail(reason: string): Promise<never>{
        await deliveriesRepo.markFailed(deliveryId, reason);
        throw new UnrecoverableError(reason);
    }

    const delivery = await deliveriesRepo.findById(deliveryId);
    if (!delivery) throw new UnrecoverableError(`Delivery ${deliveryId} not found`);
    if (delivery.status === "sent") return;

    if (!delivery.channelId) return fail("Channel was removed");
    const channel = await notificationChannelsRepo.findWithSecretById(delivery.channelId, delivery.projectId);
    if (!channel) return fail("Channel was removed");
    if (channel.secret === null) return fail("This channel has no saved secret");

    const sender = getSender(channel.channelType);
    if (!sender) return fail("This channel type is not supported");

    const signal = await signalsRepo.findById(delivery.signalId);
    const decision = evaluationResultSchema.safeParse(signal?.formatted);
    if (!signal || !decision.success) return fail("No decision to send");

    await deliveriesRepo.incrementAttempts(deliveryId);
    const alert = buildAlert(
        { type: signal.type as SignalType, payload: signal.payload as SignalPayload },
        decision.data,
    );
    const result = await sender.send(channel.secret, alert);

    if (result.ok) {
        await deliveriesRepo.markSent(deliveryId);
        return;
    }

    const lastAttempt = job.attemptsMade + 1 >= DELIVERY_ATTEMPTS;
    if (result.permanent || lastAttempt) return fail(result.reason);

    await deliveriesRepo.recordRetry(deliveryId, result.reason);
    throw new Error(result.reason);

}

