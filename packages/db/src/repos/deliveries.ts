import { and, asc, desc, eq, getTableColumns, inArray, lte, sql } from "drizzle-orm";
import { db } from "../client.js";
import { deliveries, notificationChannels, signals, type DeliveryRow, type DeliveryStatus } from "../schema.js";

export interface DeliveryListRow extends DeliveryRow {
  channelLabel: string | null;
  signalType: string;
  signalPayload: unknown;
  signalFormatted: unknown;
}

export interface AlertDeliveryRow {
  id: string;
  signalId: string;
  channelId: string | null;
  channelType: string;
  channelLabel: string | null;
  status: DeliveryStatus;
  attempts: number;
  error: string | null;
  sentAt: Date | null;
}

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
      .set({ attempts: sql`${deliveries.attempts} + 1`, updatedAt: new Date() })
      .where(eq(deliveries.id, id))
      .returning({ attempts: deliveries.attempts });
    return row?.attempts;
  },

  /** Slack accepted it. Clears any error left by an earlier failed attempt. */
  async markSent(id: string): Promise<void> {
    await db
      .update(deliveries)
      .set({ status: "sent", sentAt: new Date(), error: null, updatedAt: new Date() })
      .where(eq(deliveries.id, id));
  },

  /** Records why sending failed. `message` must be fixed, user-safe text. */
  async markFailed(id: string, message: string): Promise<void> {
    await db
      .update(deliveries)
      .set({ status: "failed", error: message, updatedAt: new Date() })
      .where(eq(deliveries.id, id));
  },

  async prepareRetry(id: string, projectId: string): Promise<DeliveryRow | undefined> {
    const [row] = await db
      .update(deliveries)
      .set({ status: "pending", attempts: 0, error: null, sentAt: null, updatedAt: new Date() })
      .where(
        and(eq(deliveries.id, id), eq(deliveries.projectId, projectId), eq(deliveries.status, "failed"))
      )
      .returning();
    return row;
  },

  async listPendingBefore(cutoff: Date, limit: number): Promise<DeliveryRow[]> {
    return db
      .select()
      .from(deliveries)
      .where(and(eq(deliveries.status, "pending"), lte(deliveries.updatedAt, cutoff)))
      .orderBy(asc(deliveries.updatedAt), asc(deliveries.id))
      .limit(limit);
  },

  /**
   * A project's deliveries, newest first, each with the signal it was about and the channel's
   * label (null once the channel is removed). Same keyset pagination as signalsRepo.listByProject.
   */
  async listByProject(projectId: string, opts: ListDeliveriesOptions): Promise<DeliveryListRow[]> {
    const filters = [eq(deliveries.projectId, projectId)];

    if (opts.cursor) {
      filters.push(
        sql`(${deliveries.createdAt}, ${deliveries.id}) < (
          select created_at, id from deliveries where id = ${opts.cursor} and project_id = ${projectId}
        )`,
      );
    }

    return db
      .select({
        ...getTableColumns(deliveries),
        channelLabel: notificationChannels.label,
        signalType: signals.type,
        signalPayload: signals.payload,
        signalFormatted: signals.formatted,
      })
      .from(deliveries)
      .innerJoin(signals, eq(signals.id, deliveries.signalId))
      .leftJoin(notificationChannels, eq(notificationChannels.id, deliveries.channelId))
      .where(and(...filters))
      .orderBy(desc(deliveries.createdAt), desc(deliveries.id))
      .limit(opts.limit + 1);
  },

  async listByProjectSignalIds(projectId: string, signalIds: string[]): Promise<AlertDeliveryRow[]> {
    if (signalIds.length === 0) return [];
    return db
      .select({
        id: deliveries.id,
        signalId: deliveries.signalId,
        channelId: deliveries.channelId,
        channelType: deliveries.channelType,
        channelLabel: notificationChannels.label,
        status: deliveries.status,
        attempts: deliveries.attempts,
        error: deliveries.error,
        sentAt: deliveries.sentAt,
      })
      .from(deliveries)
      .leftJoin(notificationChannels, eq(notificationChannels.id, deliveries.channelId))
      .where(and(eq(deliveries.projectId, projectId), inArray(deliveries.signalId, signalIds)))
      .orderBy(deliveries.createdAt, deliveries.id);
  },

  /** A temporary failure with attempts left: keeps status "pending", records why. */
  async recordRetry(id: string, reason: string): Promise<void> {
    await db
      .update(deliveries)
      .set({ error: reason, updatedAt: new Date() })
      .where(eq(deliveries.id, id));
  },
};
