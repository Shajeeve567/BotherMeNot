import { notificationQueue, DELIVERY_ATTEMPTS } from "@bother-me-not/queue";
import type { ProcessNotificationJobData } from "@bother-me-not/contracts";

export async function enqueueDelivery(deliveryId: string): Promise<void> {
    await notificationQueue.add(
        "notification-delivery",
        { deliveryId } satisfies ProcessNotificationJobData,
        {
            jobId: deliveryId,
            attempts: DELIVERY_ATTEMPTS,
            backoff: { type: "exponential", delay: 10_000 },
            removeOnComplete: true,
            removeOnFail: { age: 7 * 24 * 3600 },
        }
    );
}
