import { Worker, type Job } from "bullmq";
import type { ProcessSignalJobData } from "@bother-me-not/contracts";
import { QUEUES, redisConnection } from "@bother-me-not/queue";

// worker for fall-back system
export function startWorker(): Worker<ProcessSignalJobData> {
  const worker = new Worker<ProcessSignalJobData>(
    QUEUES.FALLBACK,
    async (job: Job<ProcessSignalJobData>) => {
      console.log(`Processing job ${job.id} for ${job.data.signalId}...`);
    },
    { connection: redisConnection }
  );

  worker.on("completed", (job) => {
    console.log(`Job ${job.id} completed successfully!`);
  });

  worker.on("failed", (job, err) => {
    console.error(`Job ${job?.id} failed: ${err.message}`);
  });

  return worker;
}
