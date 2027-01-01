import type { FastifyInstance } from "fastify";
import { notificationChannelsRepo } from "@bother-me-not/db";
import { upsertNotificationChannelSchema } from "@bother-me-not/contracts";
import { getSender, testAlert } from "@bother-me-not/notify";
import { requireOwnedProject } from "./ownership.js";

type ChannelParams = { id: string; type: string };

export async function registerNotificationChannelRoutes(app: FastifyInstance): Promise<void> {
    app.get("/api/projects/:id/notification-channels", { preHandler: app.authenticate }, async (request, reply) => {
        const { id } = request.params as { id: string };
        const project = await requireOwnedProject(id, request.user.userId);
        if (!project) return reply.code(404).send({ error: "Not found" });

        const channels = await notificationChannelsRepo.findPublicByProjectId(id);
        return { channels };
    });

    app.put("/api/projects/:id/notification-channels/:type", { preHandler: app.authenticate }, async (request, reply) => {
        const { id, type } = request.params as ChannelParams;
        const project = await requireOwnedProject(id, request.user.userId);
        if (!project) return reply.code(404).send({ error: "Not found" });

        const sender = getSender(type);
        if (!sender) return reply.code(404).send({ error: "Unknown channel type" });

        const body = upsertNotificationChannelSchema.parse(request.body);
        const problem = sender.validateTarget({ config: {}, secret: body.secret });
        if (problem) return reply.code(400).send({ error: problem });

        const channel = await notificationChannelsRepo.upsert(id, {
            channelType: sender.type,
            secret: body.secret,
            label: body.label,
        });
        return { channel };
    });

    app.delete("/api/projects/:id/notification-channels/:type", { preHandler: app.authenticate }, async (request, reply) => {
        const { id, type } = request.params as ChannelParams;
        const project = await requireOwnedProject(id, request.user.userId);
        if (!project) return reply.code(404).send({ error: "Not found" });

        await notificationChannelsRepo.deleteByProjectAndType(id, type);
        return reply.code(204).send();
    });

    app.post("/api/projects/:id/notification-channels/:type/test", { preHandler: app.authenticate }, async (request, reply) => {
        const { id, type } = request.params as ChannelParams;
        const project = await requireOwnedProject(id, request.user.userId);
        if (!project) return reply.code(404).send({ error: "Not found" });

        const sender = getSender(type);
        if (!sender) return reply.code(404).send({ error: "Unknown channel type" });

        const saved = await notificationChannelsRepo.findPublicByProjectAndType(id, sender.type);
        if (!saved) return reply.code(404).send({ error: "This channel isn't connected yet" });

        const channel = await notificationChannelsRepo.findWithSecretById(saved.id, id);
        if (!channel) return reply.code(404).send({ error: "This channel isn't connected yet" });

        const result = await sender.send({ config: channel.config, secret: channel.secret }, testAlert());
        return result.ok ? { sent: true } : { sent: false, reason: result.reason };
    });
}
