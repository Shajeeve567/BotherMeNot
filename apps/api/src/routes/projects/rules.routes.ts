import type { FastifyInstance } from "fastify";
import { evaluateRules, parseStoredRule, previewRulesBodySchema, saveRulesBodySchema } from "@bother-me-not/contracts";
import { projectRulesRepo, signalsRepo, type ProjectRuleRow } from "@bother-me-not/db";
import { requireOwnedProject } from "./ownership.js";

function toRuleResponse(row: ProjectRuleRow) {
  const rule = parseStoredRule(row);
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled,
    position: row.position,
    conditions: rule.conditions,
    action: rule.action,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function registerRuleRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/projects/:id/rules", { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const project = await requireOwnedProject(id, request.user.userId);
    if (!project) return reply.code(404).send({ error: "Not found" });

    const rows = await projectRulesRepo.findByProjectId(id);
    return { rules: rows.map(toRuleResponse) };
  });

  app.put("/api/projects/:id/rules", { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const project = await requireOwnedProject(id, request.user.userId);
    if (!project) return reply.code(404).send({ error: "Not found" });

    const body = saveRulesBodySchema.parse(request.body);
    const rows = await projectRulesRepo.replaceForProject(
      id,
      body.rules.map((rule) => ({
        id: rule.id,
        name: rule.name,
        enabled: rule.enabled,
        conditions: rule.conditions,
        action: rule.action.type,
        urgency: rule.action.type === "deliver" ? rule.action.urgency : null,
      })),
    );
    return { rules: rows.map(toRuleResponse) };
  });

  app.post("/api/projects/:id/rules/preview", { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const project = await requireOwnedProject(id, request.user.userId);
    if (!project) return reply.code(404).send({ error: "Not found" });

    const body = previewRulesBodySchema.parse(request.body);
    const signal = await signalsRepo.findById(body.signalId);
    if (!signal || signal.projectId !== id) return reply.code(404).send({ error: "Event not found" });

    const rows = await projectRulesRepo.findByProjectId(id);
    const decision = evaluateRules(
      { type: signal.type, payload: signal.payload },
      rows.map(parseStoredRule),
    );

    const payload = (signal.payload ?? {}) as Record<string, unknown>;
    return {
      signal: {
        id: signal.id,
        type: signal.type,
        status: signal.status,
        receivedAt: signal.receivedAt,
        repo: typeof payload.repo === "string" ? payload.repo : null,
        title: typeof payload.title === "string" ? payload.title : null,
        author: typeof payload.author === "string" ? payload.author : null,
        labels: Array.isArray(payload.labels)
          ? payload.labels.filter((label): label is string => typeof label === "string")
          : [],
      },
      decision,
    };
  });
}
