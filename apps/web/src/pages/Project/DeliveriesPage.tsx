import { Link } from "react-router";
import { Button } from "../../components/ui/Button";
import { Notice } from "../../components/ui/Notice";
import { Panel } from "../../components/ui/Panel";
import { Skeleton } from "../../components/ui/Skeleton";
import { describeError } from "../../lib/api";
import { formatAgo } from "../../lib/format";
import type { Delivery } from "../../lib/notifications";
import { useChannels, useDeliveries } from "../../lib/queries";
import { useCurrentProject } from "./ProjectLayout";
import styles from "./ProjectPages.module.css";

const STATUS_LABEL: Record<Delivery["status"], string> = {
  sent: "Sent",
  pending: "Sending",
  failed: "Failed",
};

/** Where alerts went: every attempt to tell a channel about an alert, newest first. */
export function DeliveriesPage() {
  const project = useCurrentProject();
  const channels = useChannels(project.id);
  const deliveries = useDeliveries(project.id);
  const items = deliveries.data?.pages.flatMap((p) => p.deliveries) ?? [];
  const settings = `/dashboard/projects/${encodeURIComponent(project.id)}/settings`;

  return (
    <>
      <title>{`${project.name} deliveries · Bother Me Not`}</title>

      {channels.data && channels.data.length === 0 && (
        <Panel
          eyebrow="NO DESTINATION"
          title="Slack isn't connected"
          description="The AI still decides which alerts matter, but they aren't sent anywhere until you connect a channel."
        >
          <Link to={settings} className={styles.link}>
            Connect Slack in Settings
          </Link>
        </Panel>
      )}

      {deliveries.isPending ? (
        <Skeleton label="Deliveries loading" />
      ) : deliveries.isError ? (
        <Notice tone="error">{describeError(deliveries.error)}</Notice>
      ) : items.length === 0 ? (
        <p className={styles.empty}>Nothing sent yet. Alerts the AI decides to deliver will show up here.</p>
      ) : (
        <>
          <ul className={styles.rows} aria-label="Deliveries">
            {items.map((d) => (
              <DeliveryRow key={d.id} delivery={d} />
            ))}
          </ul>
          {deliveries.hasNextPage && (
            <div>
              <Button
                variant="secondary"
                onClick={() => void deliveries.fetchNextPage()}
                pending={deliveries.isFetchingNextPage}
                pendingLabel="Loading…"
              >
                Load more
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function DeliveryRow({ delivery: d }: { delivery: Delivery }) {
  const title = d.signal.summary ?? d.signal.title ?? "Untitled event";
  const channel = d.channelRemoved ? `${d.channelType} (removed)` : (d.channelLabel ?? d.channelType);
  const when = d.sentAt ? `sent ${formatAgo(d.sentAt)}` : `queued ${formatAgo(d.createdAt)}`;
  const tone = d.status === "sent" ? styles.badgeSent : d.status === "failed" ? styles.badgeFailed : "";

  return (
    <li className={styles.row}>
      <span className={styles.rowTitle}>
        {d.signal.url ? (
          <a href={d.signal.url} target="_blank" rel="noopener noreferrer" className={styles.rowLink}>
            {title}
          </a>
        ) : (
          title
        )}
      </span>
      <span className={styles.rowMeta}>
        {[d.signal.repo, channel, when, d.attempts > 1 ? `${d.attempts} attempts` : null].filter(Boolean).join(" · ")}
      </span>
      <span className={`${styles.badge} ${tone}`}>{STATUS_LABEL[d.status]}</span>
      {d.error && d.status !== "sent" && <span className={styles.rowError}>{d.error}</span>}
    </li>
  );
}
