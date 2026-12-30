import { and, asc, eq } from "drizzle-orm";
import { db } from "../client.js";
import { encryptSecret, decryptSecret } from "../crypto.js";
import { notificationChannels, type NotificationChannelRow } from "../schema.js";

export interface CreateNotificationChannelInput {
  projectId: string;
  channelType: string;
  label?: string | null;
  config?: Record<string, unknown>;
  secret?: string | null;
}

export interface UpdateNotificationChannelInput {
  label?: string | null;
  config?: Record<string, unknown>;
  secret?: string;
}

export type UpsertNotificationChannelInput = Omit<
  CreateNotificationChannelInput,
  "projectId" | "secret" | "config"
> & { secret: string };

export type PublicNotificationChannel = Omit<NotificationChannelRow, "secretEncrypted">;
export interface NotificationChannelWithSecret extends PublicNotificationChannel {
  secret: string | null;
}

const publicColumns = {
  id: notificationChannels.id,
  projectId: notificationChannels.projectId,
  channelType: notificationChannels.channelType,
  config: notificationChannels.config,
  label: notificationChannels.label,
  secretHint: notificationChannels.secretHint,
  createdAt: notificationChannels.createdAt,
  updatedAt: notificationChannels.updatedAt,
};

function secretValues(secret: string, projectId: string) {
  const value = secret.trim();
  if (!value) throw new Error("Notification channel secret is required");
  return {
    secretEncrypted: encryptSecret(value, projectId),
    secretHint: value.slice(-4),
  };
}

function optionalSecretValues(secret: string | null | undefined, projectId: string) {
  if (secret === undefined || secret === null) {
    return { secretEncrypted: null, secretHint: null };
  }
  return secretValues(secret, projectId);
}

export const notificationChannelsRepo = {
  async create(input: CreateNotificationChannelInput): Promise<PublicNotificationChannel> {
    const { secret, config, ...channel } = input;
    const [row] = await db
      .insert(notificationChannels)
      .values({
        ...channel,
        config: config ?? {},
        ...optionalSecretValues(secret, input.projectId),
      })
      .returning(publicColumns);
    if (!row) throw new Error("Failed to create notification channel");
    return row;
  },

  async updateForProject(
    id: string,
    projectId: string,
    input: UpdateNotificationChannelInput
  ): Promise<PublicNotificationChannel | undefined> {
    const changes: Partial<typeof notificationChannels.$inferInsert> = { updatedAt: new Date() };
    if (input.label !== undefined) changes.label = input.label;
    if (input.config !== undefined) changes.config = input.config;
    if (input.secret !== undefined) Object.assign(changes, secretValues(input.secret, projectId));

    const [row] = await db
      .update(notificationChannels)
      .set(changes)
      .where(and(eq(notificationChannels.id, id), eq(notificationChannels.projectId, projectId)))
      .returning(publicColumns);
    return row;
  },

  async upsert(projectId: string, input: UpsertNotificationChannelInput): Promise<PublicNotificationChannel> {
    const { channelType, label, secret } = input;
    const credentials = secretValues(secret, projectId);
    const [existing] = await db
      .select({ id: notificationChannels.id })
      .from(notificationChannels)
      .where(and(eq(notificationChannels.projectId, projectId), eq(notificationChannels.channelType, channelType)))
      .orderBy(asc(notificationChannels.createdAt))
      .limit(1);

    if (existing) {
      const [row] = await db
        .update(notificationChannels)
        .set({ ...credentials, ...(label !== undefined ? { label } : {}), updatedAt: new Date() })
        .where(eq(notificationChannels.id, existing.id))
        .returning(publicColumns);
      if (!row) throw new Error("Failed to save notification channel");
      return row;
    }

    const [row] = await db
      .insert(notificationChannels)
      .values({ projectId, channelType, label, ...credentials })
      .returning(publicColumns);
    if (!row) throw new Error("Failed to save notification channel");
    return row;
  },

  async findPublicByProjectId(projectId: string): Promise<PublicNotificationChannel[]> {
    return db
      .select(publicColumns)
      .from(notificationChannels)
      .where(eq(notificationChannels.projectId, projectId))
      .orderBy(
        asc(notificationChannels.channelType),
        asc(notificationChannels.createdAt),
        asc(notificationChannels.id)
      );
  },

  async findPublicByProjectAndType(
    projectId: string,
    channelType: string
  ): Promise<PublicNotificationChannel | undefined> {
    const [row] = await db
      .select(publicColumns)
      .from(notificationChannels)
      .where(and(eq(notificationChannels.projectId, projectId), eq(notificationChannels.channelType, channelType)))
      .orderBy(asc(notificationChannels.createdAt))
      .limit(1);
    return row;
  },

  async findWithSecretById(id: string, projectId: string): Promise<NotificationChannelWithSecret | undefined> {
    const [row] = await db
      .select()
      .from(notificationChannels)
      .where(and(eq(notificationChannels.id, id), eq(notificationChannels.projectId, projectId)))
      .limit(1);
    if (!row) return undefined;
    const { secretEncrypted, ...channel } = row;
    return {
      ...channel,
      secret: secretEncrypted === null ? null : decryptSecret(secretEncrypted, projectId),
    };
  },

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
