import { Queue } from "bullmq";

export const redisConnection = {
  host: process.env.REDIS_HOST ?? "localhost",
  port: Number(process.env.REDIS_PORT ?? 6379),
};

export const DELIVERY_ATTEMPTS = 5;

export const QUEUES = {
  AI_ENGINE: "ai-engine-processing",
  FALLBACK: "signal-processing",
  DELIVERY: "notification-delivery"
} as const;

export const aiQueue = new Queue(QUEUES.AI_ENGINE, { connection: redisConnection });
export const signalQueue = new Queue(QUEUES.FALLBACK, { connection: redisConnection });

export const notificationQueue = new Queue(QUEUES.DELIVERY, { connection: redisConnection, defaultJobOptions: {
  attempts: DELIVERY_ATTEMPTS
}});

