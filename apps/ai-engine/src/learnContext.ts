import {
  aiModelConfigsRepo,
  projectContextRepo,
  type ProjectRow,
  type SignalRow,
} from "@bother-me-not/db";
import type { EvaluationResult } from "@bother-me-not/contracts";
import { evaluateProjectContext } from "./contextAgent.js";
import { resolveModel } from "./resolveModel.js";

const PLACEHOLDER_NOTE =
  /^\(?\s*(?:none|n\/a|empty|nothing(?:\s+learned)?|no\s+(?:existing\s+)?note(?:\s+yet)?|null|undefined)\s*\)?\.?$/i;

export interface LearnContextInput {
  project: ProjectRow;
  signal: SignalRow;
  decision: EvaluationResult;
  existing?: string;
}

export async function updateLearnedContext(input: LearnContextInput): Promise<void> {
  const aiConfig = await aiModelConfigsRepo.findWithKeyByProjectId(input.project.id);
  const context = await evaluateProjectContext({
    project: input.project,
    signal: input.signal,
    decision: input.decision,
    existing: input.existing,
    model: resolveModel(aiConfig),
  });

  const next = context.trim();
  if (!next || PLACEHOLDER_NOTE.test(next) || next === input.existing?.trim()) return;
  await projectContextRepo.upsert(input.project.id, next);
}
