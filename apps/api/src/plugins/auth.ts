import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import {config} from "../config.js";

export async function registerAuth(app: FastifyInstance): Promise<void> {

    await app.register(cookie);
    await app.register(jwt, {
        secret: config.jwtSecret,
        cookie: {
            cookieName: "session",
            signed: false
        },
    });

    app.decorate("authenticate", async (request: FastifyRequest, reply: FastifyReply) => {
        try{
            // also rejects an expired token: jwtVerify checks `exp` when the token has one
            await request.jwtVerify({ onlyCookie: true });
        } catch {
            return reply.code(401).send({ error: "Unauthorized" });
        }

        // Only a real session passes: it names a user and carries an expiry. This retires the
        // never-expiring cookies issued before sessions had a lifetime (those users sign in once
        // more), and stops any other token we sign, like the GitHub install `state`, being used as one.
        const claims = request.user as { userId?: unknown; exp?: unknown };
        if (typeof claims.userId !== "string" || typeof claims.exp !== "number") {
            return reply.code(401).send({ error: "Unauthorized" });
        }
    });
}
