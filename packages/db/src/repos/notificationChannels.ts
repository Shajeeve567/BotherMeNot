import { and, asc, eq } from "drizzle-orm";
import { db } from "../client.js";
import { encryptSecret, decryptSecret } from "../crypto.js";
import { notificationChannels, type NotificationChannelRow } from "../schema.js";

export interface CreateNotificationChannelInput {
  projectId: string;
  channelType: string;
  label?: string | null;
  secret: string;
}

export type UpsertNotificationChannelInput = Omit<CreateNotificationChannelInput, "projectId">;
export type PublicNotificationChannel = Omit<NotificationChannelRow, "secretEncrypted">;
export interface NotificationChannelWithSecret extends PublicNotificationChannel {
  secret: string;
}

// Public reads and writes never select the encrypted credential.
const publicColumns = {
  id: notificationChannels.id,
  projectId: notificationChannels.projectId,
  channelType: notificationChannels.channelType,
  label: notificationChannels.label,
  secretHint: notificationChannels.secretHint,
  createdAt: notificationChannels.createdAt,
  updatedAt: notificationChannels.updatedAt,
};

function secretValues(secret: string, projectId: string) {
  if (!secret.trim()) throw new Error("Notification channel secret is required");
  return {
    secretEncrypted: encryptSecret(secret, projectId),
    secretHint: secret.slice(-4),
  };
}

export const notificationChannelsRepo = {
  async create(input: CreateNotificationChannelInput): Promise<PublicNotificationChannel> {
    const { secret, ...channel } = input;
    const [row] = await db
      .insert(notificationChannels)
      .values({ ...channel, ...secretValues(secret, input.projectId) })
      .returning(publicColumns);
    if (!row) throw new Error("Failed to create notification channel");
    return row;
  },

  // Replace the secret atomically. Omit label to preserve it; pass null to clear it.
  async upsert(projectId: string, input: UpsertNotificationChannelInput): Promise<PublicNotificationChannel> {
    const { channelType, label, secret } = input;
    const credentials = secretValues(secret, projectId);
    const [row] = await db
      .insert(notificationChannels)
      .values({ projectId, channelType, label, ...credentials })
      .onConflictDoUpdate({
        target: [notificationChannels.projectId, notificationChannels.channelType],
        set: { ...credentials, ...(label !== undefined ? { label } : {}), updatedAt: new Date() },
      })
      .returning(publicColumns);
    if (!row) throw new Error("Failed to save notification channel");
    return row;
  },

  async findPublicByProjectId(projectId: string): Promise<PublicNotificationChannel[]> {
    return db
      .select(publicColumns)
      .from(notificationChannels)
      .where(eq(notificationChannels.projectId, projectId))
      .orderBy(asc(notificationChannels.channelType));
  },

  async findPublicByProjectAndType(
    projectId: string,
    channelType: string
  ): Promise<PublicNotificationChannel | undefined> {
    const [row] = await db
      .select(publicColumns)
      .from(notificationChannels)
      .where(and(eq(notificationChannels.projectId, projectId), eq(notificationChannels.channelType, channelType)))
      .limit(1);
    return row;
  },

  // Delivery worker only. Require the project as well as the channel ID.
  async findWithSecretById(id: string, projectId: string): Promise<NotificationChannelWithSecret | undefined> {
    const [row] = await db
      .select()
      .from(notificationChannels)
      .where(and(eq(notificationChannels.id, id), eq(notificationChannels.projectId, projectId)))
      .limit(1);
    if (!row) return undefined;
    const { secretEncrypted, ...channel } = row;
    return { ...channel, secret: decryptSecret(secretEncrypted, projectId) };
  },

  // Edit display metadata without requiring the secret again.
  async updateLabelForProject(
    id: string,
    projectId: string,
    label: string | null
  ): Promise<PublicNotificationChannel | undefined> {
    const [row] = await db
      .update(notificationChannels)
      .set({ label, updatedAt: new Date() })
      .where(and(eq(notificationChannels.id, id), eq(notificationChannels.projectId, projectId)))
      .returning(publicColumns);
    return row;
  },

  async deleteForProject(id: string, projectId: string): Promise<boolean> {
    const rows = await db
      .delete(notificationChannels)
      .where(and(eq(notificationChannels.id, id), eq(notificationChannels.projectId, projectId)))
      .returning({ id: notificationChannels.id });
    return rows.length > 0;
  },

  async deleteByProjectAndType(projectId: string, channelType: string): Promise<boolean> {
    const rows = await db
      .delete(notificationChannels)
      .where(and(eq(notificationChannels.projectId, projectId), eq(notificationChannels.channelType, channelType)))
      .returning({ id: notificationChannels.id });
    return rows.length > 0;
  },
};
