import { api } from "./api";

/** The AI-learned note, as GET /api/projects/:id/context returns it. */
export interface ProjectContext {
  context: string | null;
  updatedAt: string | null;
}

const path = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/context`;

export const projectContextApi = {
  get: (projectId: string, signal?: AbortSignal) => api<ProjectContext>(path(projectId), { signal }),
  clear: (projectId: string) => api<void>(path(projectId), { method: "DELETE" }),
};
