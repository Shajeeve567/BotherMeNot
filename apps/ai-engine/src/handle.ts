import { Job, UnrecoverableError } from "bullmq";
import { evaluationResultSchema, type EvaluationResult, type ProcessSignalJobData } from "@bother-me-not/contracts";
import { signalsRepo, projectsRepo, aiModelConfigsRepo, projectContextRepo, type ProjectRow, type SignalRow } from "@bother-me-not/db";
import { buildInstructions } from "./buildInstructions.js";
import { formatSignal } from "./formatSignal.js";
import { describeProviderFailure, isPermanentProviderError } from "./providerErrors.js";
import { queueDeliveries } from "./queueDeliveries.js";
import { resolveModel } from "./resolveModel.js";
import { evaluateSignal } from "./signalAgent.js";
import { updateLearnedContext } from "./learnContext.js";

export async function handleSignal(job: Job<ProcessSignalJobData>): Promise<void> {
  const signal = await signalsRepo.findById(job.data.signalId);
  if (!signal) throw new UnrecoverableError(`Signal ${job.data.signalId} not found`);
  if (signal.status === "processed") return;

  const project = await projectsRepo.findById(signal.projectId);
  if (!project) throw new UnrecoverableError(`Project ${signal.projectId} not found`);

  const learned = await projectContextRepo.findByProjectId(project.id);

  await signalsRepo.updateStatus(signal.id, "processing");

  // A retry after the AI already answered reuses that answer: no second bill, no changed mind.
  const saved = evaluationResultSchema.safeParse(signal.formatted);
  const decision = saved.success ? saved.data : await evaluate(signal, project, learned?.context);
  if (!saved.success) await signalsRepo.updateFormatted(signal.id, decision);

  // Outside evaluate's catch, so a queue or database problem is never blamed on the AI provider.
  const queued = await queueDeliveries(signal, decision);

  try {
    await updateLearnedContext({ project, signal, decision, existing: learned?.context });
  } catch (err) {
    console.error(`[ai-engine] context update failed for signal ${signal.id}`, err);
  }

  await signalsRepo.updateStatus(signal.id, "processed");
  console.log(
    `[ai-engine] signal ${signal.id}: deliver=${decision.deliver} urgency=${decision.urgency} model=${decision.model} queued=${queued}`
  );
}

async function evaluate(
  signal: SignalRow,
  project: ProjectRow,
  learnedContext?: string
): Promise<EvaluationResult> {
  try {
    const aiConfig = await aiModelConfigsRepo.findWithKeyByProjectId(project.id);
    return await evaluateSignal({
      instructions: buildInstructions(project, learnedContext),
      prompt: formatSignal(signal),
      model: resolveModel(aiConfig),
    });
  } catch (err) {
    // the stored reason is always fixed text, never the provider's own message
    if (isPermanentProviderError(err)) {
      const reason = describeProviderFailure(err);
      await signalsRepo.markFailed(signal.id, reason);
      throw new UnrecoverableError(reason);
    }
    await signalsRepo.markFailed(signal.id, "The AI provider had a temporary problem. Try again later");
    throw err;
  }
}
