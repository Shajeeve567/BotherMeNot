import type { FastifyInstance } from "fastify";
import { deliveriesRepo, type DeliveryListRow } from "@bother-me-not/db";
import { evaluationResultSchema, listDeliveriesQuerySchema } from "@bother-me-not/contracts";
import { requireOwnedProject } from "./ownership.js";

/** What the Deliveries tab needs. The channel secret and raw payload never leave the server. */
function toDelivery(row: DeliveryListRow) {
  const p = (row.signalPayload ?? {}) as Record<string, unknown>;
  const decision = evaluationResultSchema.safeParse(row.signalFormatted);

  return {
    id: row.id,
    status: row.status,
    attempts: row.attempts,
    error: row.error,
    sentAt: row.sentAt,
    createdAt: row.createdAt,
    channelType: row.channelType,
    channelLabel: row.channelLabel,
    channelRemoved: row.channelId === null,
    signal: {
      id: row.signalId,
      type: row.signalType,
      repo: typeof p.repo === "string" ? p.repo : null,
      title: typeof p.title === "string" ? p.title : null,
      url: typeof p.url === "string" && p.url.startsWith("https://") ? p.url : null,
      summary: decision.success ? decision.data.summary : null,
      urgency: decision.success ? decision.data.urgency : null,
    },
  };
}

export async function registerDeliveryRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/projects/:id/deliveries", { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const project = await requireOwnedProject(id, request.user.userId);
    if (!project) return reply.code(404).send({ error: "Not found" });

    const { limit, cursor } = listDeliveriesQuerySchema.parse(request.query);
    const rows = await deliveriesRepo.listByProject(id, { limit, cursor });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      deliveries: page.map(toDelivery),
      nextCursor: hasMore ? page[page.length - 1]!.id : null,
    };
  });
}
