import { Worker, UnrecoverableError } from "bullmq";
import type { ProcessNotificationJobData } from "@bother-me-not/contracts";
import { QUEUES, redisConnection, DELIVERY_ATTEMPTS } from "@bother-me-not/queue";
import { deliveriesRepo } from "@bother-me-not/db";
import { handleDelivery } from "./handleDelivery.js";

export function startNotificationWorker(): Worker<ProcessNotificationJobData> {
  const worker = new Worker<ProcessNotificationJobData>(QUEUES.DELIVERY, handleDelivery, {
    connection: redisConnection,
    concurrency: 5,
  });

  worker.on("completed", (job) => {
    console.log(`[notify] job ${job.id} completed`);
  });

  worker.on("failed", async (job, err) => {
    console.error(`[notify] job ${job?.id} failed: ${err.message}`);
    if (!job || err instanceof UnrecoverableError) return;
    if (job.attemptsMade < DELIVERY_ATTEMPTS) return;
    try {
      await deliveriesRepo.markFailed(job.data.deliveryId, "Delivery failed after several attempts");
    } catch (markErr) {
      console.error(`[notify] could not mark delivery ${job.data.deliveryId} failed`, markErr);
    }
  });

  return worker;
}
