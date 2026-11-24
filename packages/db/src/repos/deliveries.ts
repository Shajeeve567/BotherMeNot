import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../client.js";
import { deliveries, type DeliveryRow } from "../schema.js";

export interface CreatePendingDeliveryInput {
  signalId: string;
  projectId: string;
  channelId: string;
  channelType: string;
}

export interface ListDeliveriesOptions {
  limit: number;
  /** id of the last delivery on the previous page */
  cursor?: string;
}

export const deliveriesRepo = {
  /**
   * Records the intent to send a signal to a channel, before anything is sent.
   */
  async createPending(input: CreatePendingDeliveryInput): Promise<DeliveryRow> {
    const [inserted] = await db
      .insert(deliveries)
      .values(input)
      .onConflictDoNothing({ target: [deliveries.signalId, deliveries.channelId] })
      .returning();
    if (inserted) return inserted;

    const [existing] = await db
      .select()
      .from(deliveries)
      .where(and(eq(deliveries.signalId, input.signalId), eq(deliveries.channelId, input.channelId)))
      .limit(1);
    if (!existing) throw new Error("Delivery conflict resolved but no row found");
    return existing;
  },

  async findById(id: string): Promise<DeliveryRow | undefined> {
    const [row] = await db.select().from(deliveries).where(eq(deliveries.id, id)).limit(1);
    return row;
  },

  /** Counts a try. Done in SQL so two workers can't both read 1 and write 2. */
  async incrementAttempts(id: string): Promise<number | undefined> {
    const [row] = await db
      .update(deliveries)
      .set({ attempts: sql`${deliveries.attempts} + 1` })
      .where(eq(deliveries.id, id))
      .returning({ attempts: deliveries.attempts });
    return row?.attempts;
  },

  /** Slack accepted it. Clears any error left by an earlier failed attempt. */
  async markSent(id: string): Promise<void> {
    await db
      .update(deliveries)
      .set({ status: "sent", sentAt: new Date(), error: null })
      .where(eq(deliveries.id, id));
  },

  /** Records why sending failed. `message` must be fixed, user-safe text. */
  async markFailed(id: string, message: string): Promise<void> {
    await db.update(deliveries).set({ status: "failed", error: message }).where(eq(deliveries.id, id));
  },

  /** A project's deliveries, newest first. Same keyset pagination as signalsRepo.listByProject. */
  async listByProject(projectId: string, opts: ListDeliveriesOptions): Promise<DeliveryRow[]> {
    const filters = [eq(deliveries.projectId, projectId)];

    if (opts.cursor) {
      filters.push(
        sql`(${deliveries.createdAt}, ${deliveries.id}) < (
          select created_at, id from deliveries where id = ${opts.cursor} and project_id = ${projectId}
        )`,
      );
    }

    return db
      .select()
      .from(deliveries)
      .where(and(...filters))
      .orderBy(desc(deliveries.createdAt), desc(deliveries.id))
      .limit(opts.limit + 1);
  },

  /** A temporary failure with attempts left: keeps status "pending", records why. */
  async recordRetry(id: string, reason: string): Promise<void> {
    await db.update(deliveries).set({ error: reason }).where(eq(deliveries.id, id));
  },
};
