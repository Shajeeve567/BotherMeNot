export { db } from "./client.js";
export { assertEncryptionKey } from "./crypto.js";
export { signals, type SignalRow, type NewSignalRow } from "./schema.js";
export { users, type UserRow, type NewUserRow } from "./schema.js";
export { authIdentities, type AuthIdentityRow, type NewAuthIdentityRow } from "./schema.js";
export { projects, type ProjectRow, type NewProjectRow } from "./schema.js";
export {
  projectContext,
  type ProjectContextRow,
  type NewProjectContextRow,
} from "./schema.js";
export {
  projectRules,
  type ProjectRuleAction,
  type ProjectRuleUrgency,
  type ProjectRuleRow,
  type NewProjectRuleRow,
} from "./schema.js";
export {
  projectRulesRepo,
  type SaveProjectRuleInput,
} from "./repos/projectRules.js";
export {
  notificationChannels,
  type NotificationChannelRow,
  type NewNotificationChannelRow,
} from "./schema.js";
export {
  deliveries,
  type DeliveryRow,
  type NewDeliveryRow,
  type DeliveryStatus,
} from "./schema.js";
export { signalsRepo, type SignalView, type ListSignalsOptions } from "./repos/signals.js";
export {
  deliveriesRepo,
  type AlertDeliveryRow,
  type CreatePendingDeliveryInput,
  type ListDeliveriesOptions,
  type DeliveryListRow,
} from "./repos/deliveries.js";
export { projectsRepo, type CreateProjectInput, type UpdateProjectInput } from "./repos/projects.js";
export { projectContextRepo } from "./repos/projectContext.js";
export { authIdentitiesRepo } from "./repos/authIdentities.js";
export { usersRepo, type GithubProfile } from "./repos/users.js";
export { sourceConnectionsRepo } from "./repos/sourceConnections.js";
export {
  notificationChannelsRepo,
  type CreateNotificationChannelInput,
  type UpdateNotificationChannelInput,
  type UpsertNotificationChannelInput,
  type PublicNotificationChannel,
  type NotificationChannelWithSecret,
} from "./repos/notificationChannels.js";
export type { CreateSourceConnectionResult } from "./repos/sourceConnections.js";
export {
  aiModelConfigsRepo,
  type PublicAiModelConfig,
  type AiModelConfigWithKey,
  type UpsertAiModelConfigInput,
  type UpsertAiModelConfigResult,
} from "./repos/aiModelConfigs.js";
