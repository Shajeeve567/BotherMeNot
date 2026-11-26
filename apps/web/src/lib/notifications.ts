import type { UpsertNotificationChannelBody } from "@bother-me-not/contracts";
import { api } from "./api";

/** Where a project's alerts go. The secret (webhook URL) is write-only and never returned. */
export interface NotificationChannel {
  id: string;
  channelType: string;
  label: string | null;
  /** Last 4 characters of the stored secret. */
  secretHint: string;
  createdAt: string;
  updatedAt: string;
}

export type TestResult = { sent: true } | { sent: false; reason: string };

export type DeliveryStatus = "pending" | "sent" | "failed";

/** One attempt to tell a channel about an alert, as `GET /deliveries` returns it. */
export interface Delivery {
  id: string;
  status: DeliveryStatus;
  attempts: number;
  /** Fixed, user-safe text. On a pending delivery it is why the last try is being retried. */
  error: string | null;
  sentAt: string | null;
  createdAt: string;
  channelType: string;
  channelLabel: string | null;
  channelRemoved: boolean;
  signal: {
    id: string;
    type: string;
    repo: string | null;
    title: string | null;
    url: string | null;
    summary: string | null;
    urgency: "high" | "medium" | "low" | null;
  };
}

export interface DeliveriesPage {
  deliveries: Delivery[];
  nextCursor: string | null;
}

const base = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}`;
const channelPath = (projectId: string, type: string) =>
  `${base(projectId)}/notification-channels/${encodeURIComponent(type)}`;

export const channelsApi = {
  list: async (projectId: string, signal?: AbortSignal) =>
    (await api<{ channels: NotificationChannel[] }>(`${base(projectId)}/notification-channels`, { signal })).channels,

  save: async (projectId: string, type: string, body: UpsertNotificationChannelBody) =>
    (await api<{ channel: NotificationChannel }>(channelPath(projectId, type), { method: "PUT", json: body })).channel,

  remove: (projectId: string, type: string) => api<void>(channelPath(projectId, type), { method: "DELETE" }),

  test: (projectId: string, type: string) =>
    api<TestResult>(`${channelPath(projectId, type)}/test`, { method: "POST" }),
};

export const deliveriesApi = {
  list: (projectId: string, cursor: string | undefined, signal?: AbortSignal) => {
    const params = new URLSearchParams({ limit: "20" });
    if (cursor) params.set("cursor", cursor);
    return api<DeliveriesPage>(`${base(projectId)}/deliveries?${params}`, { signal });
  },
};
