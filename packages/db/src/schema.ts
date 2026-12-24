import { sql } from "drizzle-orm";
import { pgTable, uuid, text, jsonb, timestamp, integer, index, unique, check, boolean } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email"),
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;


export const sourceConnections = pgTable(
  "source_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    sourceType: text("source_type").notNull(), // "github", future: "linear", etc.
    externalId: text("external_id").notNull(), // GitHub installation id (one per GitHub account)
    repoId: text("repo_id").notNull(), // GitHub repository id; stable across renames
    repoFullName: text("repo_full_name").notNull(), // "owner/name", for display only
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    // a repo can feed exactly one project, so the webhook can resolve it unambiguously
    sourceRepoUnique: unique("source_connections_type_external_repo_unique").on(
      table.sourceType,
      table.externalId,
      table.repoId
    ),
  })
);

export type SourceConnectionRow = typeof sourceConnections.$inferSelect;
export type NewSourceConnectionRow = typeof sourceConnections.$inferInsert;


export const authIdentities = pgTable(
  "auth_identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // "github", future: "google", "email"
    providerAccountId: text("provider_account_id").notNull(), // GitHub user id, Google sub, etc.
    accessToken: text("access_token"), // nullable — not every provider needs one stored
    refreshToken: text("refresh_token"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // a composite constraint ensuring (provider + providerAccountId) always be unique
  (table) => ({
    providerAccountUnique: unique("auth_identities_provider_account_unique").on(
      table.provider,
      table.providerAccountId
    ),
  })
);

export type AuthIdentityRow = typeof authIdentities.$inferSelect;
export type NewAuthIdentityRow = typeof authIdentities.$inferInsert;


export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    aiContext: text("ai_context"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    aiContextLengthCheck: check(
      "projects_ai_context_length_check",
      sql`${table.aiContext} IS NULL OR char_length(${table.aiContext}) <= 2000`
    ),
  })
);

export type ProjectRow = typeof projects.$inferSelect;
export type NewProjectRow = typeof projects.$inferInsert;

export const projectContext = pgTable(
  "projectContext",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .unique()
      .references(() => projects.id, { onDelete: "cascade" }),
    context: text("context").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    contextLengthCheck: check(
      "projectContext_context_length_check",
      sql`char_length(btrim(${table.context})) BETWEEN 1 AND 2000`
    ),
  })
);

export type ProjectContextRow = typeof projectContext.$inferSelect;
export type NewProjectContextRow = typeof projectContext.$inferInsert;

export type ProjectRuleAction = "skip" | "deliver";
export type ProjectRuleUrgency = "low" | "medium" | "high";

// Deterministic rules that run before the AI. Order is position ascending.
export const projectRules = pgTable(
  "project_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    position: integer("position").notNull(),
    conditions: jsonb("conditions").notNull(),
    action: text("action").$type<ProjectRuleAction>().notNull(),
    urgency: text("urgency").$type<ProjectRuleUrgency>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    projectPositionIdx: index("project_rules_project_position_idx").on(table.projectId, table.position),
    actionCheck: check(
      "project_rules_action_check",
      sql`(${table.action} = 'skip' AND ${table.urgency} IS NULL) OR (${table.action} = 'deliver' AND ${table.urgency} IN ('low', 'medium', 'high'))`
    ),
  })
);

export type ProjectRuleRow = typeof projectRules.$inferSelect;
export type NewProjectRuleRow = typeof projectRules.$inferInsert;

// Where a project's alerts are sent. One channel per type per project for now.
export const notificationChannels = pgTable(
  "notification_channels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    channelType: text("channel_type").notNull(), // "slack", future: "discord", "email", "pagerduty"
    label: text("label"), // what the user calls it, e.g. "#alerts". Not secret.
    // The Slack webhook URL: anyone holding it can post to the channel, so it is encrypted
    // like the AI keys (v1.<iv>.<tag>.<ciphertext>, see crypto.ts) and never sent back out.
    secretEncrypted: text("secret_encrypted").notNull(),
    secretHint: text("secret_hint").notNull(), // last 4 characters, safe to show
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    projectTypeUnique: unique("notification_channels_project_type_unique").on(
      table.projectId,
      table.channelType
    ),
  })
);

export type NotificationChannelRow = typeof notificationChannels.$inferSelect;
export type NewNotificationChannelRow = typeof notificationChannels.$inferInsert;

export const aiModelConfigs = pgTable("ai_model_configs", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: "cascade" }), // one config per project
  provider: text("provider").notNull(), // "google" | "anthropic" | "openai", validated at the API
  model: text("model").notNull(),
  apiKeyEncrypted: text("api_key_encrypted").notNull(), // v1.<iv>.<tag>.<ciphertext>, see crypto.ts
  keyHint: text("key_hint").notNull(), // last 4 characters of the key, safe to show
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const signals = pgTable(
  "signals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    rawPayload: jsonb("raw_payload").notNull(),
    status: text("status").notNull().default("received"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    formatted: jsonb("formatted"),
    // why processing failed; fixed, user-safe text (never provider output). Null otherwise.
    error: text("error"),
  },
  (table) => ({
    sourceExternalIdProjectUnique: unique("signals_source_external_id_project_unique").on(
      table.source,
      table.externalId,
      table.projectId
    ),
  })
);

export type SignalRow = typeof signals.$inferSelect;
export type NewSignalRow = typeof signals.$inferInsert;

export type DeliveryStatus = "pending" | "sent" | "failed";

// One row per attempt to tell a channel about a signal. This is the Deliveries page's data.
export const deliveries = pgTable(
  "deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    signalId: uuid("signal_id")
      .notNull()
      .references(() => signals.id, { onDelete: "cascade" }),
    // Kept for listing a project's deliveries without joining through signals.
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Removing a channel keeps the history; the row just stops pointing at it.
    channelId: uuid("channel_id").references(() => notificationChannels.id, { onDelete: "set null" }),
    channelType: text("channel_type").notNull(), // copied from the channel so history survives its removal
    status: text("status").$type<DeliveryStatus>().notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    // why it failed; fixed, user-safe text (never Slack's own response). Null otherwise.
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    // A retry or a repeated job finds the same row instead of messaging twice.
    signalChannelUnique: unique("deliveries_signal_channel_unique").on(table.signalId, table.channelId),
    projectCreatedIdx: index("deliveries_project_created_idx").on(table.projectId, table.createdAt),
  })
);

export type DeliveryRow = typeof deliveries.$inferSelect;
export type NewDeliveryRow = typeof deliveries.$inferInsert;

