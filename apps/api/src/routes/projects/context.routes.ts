import type { FastifyInstance } from "fastify";
import { projectContextRepo } from "@bother-me-not/db";
import { requireOwnedProject } from "./ownership.js";

export async function registerProjectContextRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/projects/:id/context", { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const project = await requireOwnedProject(id, request.user.userId);
    if (!project) return reply.code(404).send({ error: "Not found" });

    const context = await projectContextRepo.findByProjectId(id);
    return {
      context: context?.context ?? null,
      updatedAt: context?.updatedAt ?? null,
    };
  });

  app.delete("/api/projects/:id/context", { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const project = await requireOwnedProject(id, request.user.userId);
    if (!project) return reply.code(404).send({ error: "Not found" });

    await projectContextRepo.deleteByProjectId(id);
    return reply.code(204).send();
  });
}
