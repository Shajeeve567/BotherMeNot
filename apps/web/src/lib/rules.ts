import type {
  EvaluationResult,
  PreviewRulesBody,
  RuleInput,
  SaveRulesBody,
} from "@bother-me-not/contracts";
import { api } from "./api";

export interface SavedRule extends RuleInput {
  id: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface RulesPreviewSignal {
  id: string;
  type: string;
  status: string;
  receivedAt: string;
  repo: string | null;
  title: string | null;
  author: string | null;
  labels: string[];
}

export interface RulesPreview {
  signal: RulesPreviewSignal;
  decision: EvaluationResult | null;
}

export const rulesApi = {
  list: (projectId: string, signal?: AbortSignal) =>
    api<{ rules: SavedRule[] }>(`/api/projects/${encodeURIComponent(projectId)}/rules`, { signal }),

  save: (projectId: string, body: SaveRulesBody) =>
    api<{ rules: SavedRule[] }>(`/api/projects/${encodeURIComponent(projectId)}/rules`, {
      method: "PUT",
      json: body,
    }),

  preview: (projectId: string, body: PreviewRulesBody) =>
    api<RulesPreview>(`/api/projects/${encodeURIComponent(projectId)}/rules/preview`, {
      method: "POST",
      json: body,
    }),
};
