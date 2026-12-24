import { aiQueue } from "@bother-me-not/queue";
import type { ProcessSignalJobData } from "@bother-me-not/contracts";

export async function enqueueAiProcessing(signalId: string): Promise<void> {
  await aiQueue.add(
    "ai-engine-processing",
    { signalId } satisfies ProcessSignalJobData,
    {
      // provider overloads last minutes, not seconds: retries at 15s, 30s, 60s, 120s
      attempts: 5,
      backoff: {
        type: "exponential",
        delay: 15_000,
      },
      removeOnComplete: true,
      removeOnFail: { age: 24 * 3600 },
    }
  );
}
