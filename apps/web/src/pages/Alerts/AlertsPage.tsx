import { signalViewSchema, type SignalView } from "@bother-me-not/contracts";
import { ExternalLink, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "../../components/ui/Button";
import { Notice } from "../../components/ui/Notice";
import { Skeleton } from "../../components/ui/Skeleton";
import type { Alert, AlertDelivery } from "../../lib/alerts";
import { describeError } from "../../lib/api";
import { formatAgo, formatDateTime } from "../../lib/format";
import { useAlerts, useChannels, useConnections } from "../../lib/queries";
import { useCurrentProject } from "../Project/ProjectLayout";
import styles from "./Alerts.module.css";

const VIEWS: { value: SignalView; label: string }[] = [
  { value: "all", label: "All" },
  { value: "delivered", label: "Approved" },
  { value: "skipped", label: "Skipped" },
  { value: "failed", label: "Failed" },
];

const EMPTY: Record<SignalView, string> = {
  all: "Nothing has come in yet. Events from connected repositories appear here as they arrive.",
  delivered: "No events have been approved for delivery yet.",
  skipped: "No events have been skipped yet.",
  failed: "No failures. Everything that arrived was evaluated.",
};

const TYPE_LABEL: Record<string, string> = {
  issues: "Issue",
  issue_comment: "Comment",
  pull_request: "Pull request",
  check_run: "Check run",
};

const URGENCY_LABEL: Record<string, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

function getAlertState(alert: Alert): "failed" | "approved" | "skipped" | "waiting" {
  if (alert.status === "failed") return "failed";
  if (!alert.decision) return "waiting";
  return alert.decision.deliver ? "approved" : "skipped";
}

const DELIVERY_LABEL: Record<AlertDelivery["status"], string> = {
  sent: "Sent",
  pending: "Sending",
  failed: "Failed",
};

type DeliveryTone = "sent" | "pending" | "failed" | "missing";

const DELIVERY_TONE_CLASS: Record<DeliveryTone, string | undefined> = {
  sent: styles.rowDeliverySent,
  pending: styles.rowDeliveryPending,
  failed: styles.rowDeliveryFailed,
  missing: styles.rowDeliveryMissing,
};

function getDeliverySummary(alert: Alert): { label: string; tone: DeliveryTone } {
  const { deliveries } = alert;
  if (deliveries.length === 0) {
    return { label: alert.status === "processed" ? "Not sent" : "Waiting to send", tone: "missing" };
  }
  const sent = deliveries.filter((d) => d.status === "sent").length;
  const pending = deliveries.filter((d) => d.status === "pending");
  if (pending.length > 0) {
    return { label: pending.some((d) => d.error) ? "Retrying" : "Sending", tone: "pending" };
  }
  if (sent === deliveries.length) {
    return { label: sent === 1 ? "Sent" : `Sent to ${sent}`, tone: "sent" };
  }
  if (sent > 0) return { label: `Sent to ${sent} of ${deliveries.length}`, tone: "failed" };
  return { label: "Failed to send", tone: "failed" };
}

function channelName(delivery: AlertDelivery) {
  const base = delivery.channelLabel ?? (delivery.channelType === "slack" ? "Slack" : delivery.channelType);
  return delivery.channelRemoved ? `${base} (removed)` : base;
}

export function AlertsPage() {
  const project = useCurrentProject();
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const parsedView = signalViewSchema.safeParse(params.get("view"));
  const view: SignalView = parsedView.success ? parsedView.data : "all";

  const alerts = useAlerts(project.id, view);
  const connections = useConnections(project.id);
  const channels = useChannels(project.id);
  const items = alerts.data?.pages.flatMap((p) => p.signals) ?? [];
  const noRepo = connections.isSuccess && connections.data.length === 0;
  const noChannel = channels.isSuccess && channels.data.length === 0;
  const settings = `/dashboard/projects/${encodeURIComponent(project.id)}/settings`;

  // Keep the selection valid whenever the filter or fetched list changes.
  useEffect(() => {
    if (items.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !items.some((a) => a.id === selectedId)) {
      setSelectedId(items[0]?.id ?? null);
    }
  }, [items, selectedId]);

  const selected = items.find((a) => a.id === selectedId) ?? items[0] ?? null;

  const approvedCount = items.filter((a) => getAlertState(a) === "approved").length;
  const skippedCount = items.filter((a) => getAlertState(a) === "skipped").length;
  const failedCount = items.filter((a) => getAlertState(a) === "failed").length;

  const setView = (next: SignalView) =>
    setParams(
      (p) => {
        p.set("view", next);
        return p;
      },
      { replace: true },
    );

  return (
    <>
      <title>{`${project.name} alerts · Bother Me Not`}</title>

      {noChannel && (
        <Notice tone="warning">
          <strong>Slack isn't connected.</strong> Approved alerts aren't being sent anywhere.{" "}
          <Link to={settings} className={styles.noticeLink}>
            Connect Slack in Settings
          </Link>
        </Notice>
      )}

      <div className={styles.toolbar}>
        <div className={styles.chips} role="group" aria-label="Filter alerts">
          {VIEWS.map((v) => (
            <button
              key={v.value}
              type="button"
              aria-pressed={view === v.value}
              className={styles.chip}
              onClick={() => setView(v.value)}
            >
              {v.label}
            </button>
          ))}
        </div>

        <div className={styles.toolbarRight}>
          {items.length > 0 && (
            <dl className={styles.summaryStrip} aria-label="Loaded alert counts">
              <div>
                <dt>Loaded</dt>
                <dd>{items.length}</dd>
              </div>
              {view === "all" && (
                <>
                  <div>
                    <dt>Approved</dt>
                    <dd className={styles.signalValue}>{approvedCount}</dd>
                  </div>
                  <div>
                    <dt>Skipped</dt>
                    <dd>{skippedCount}</dd>
                  </div>
                  {failedCount > 0 && (
                    <div>
                      <dt>Failed</dt>
                      <dd>{failedCount}</dd>
                    </div>
                  )}
                </>
              )}
            </dl>
          )}

          <Button
            variant="inverse"
            onClick={() => void alerts.refetch()}
            pending={alerts.isRefetching && !alerts.isFetchingNextPage}
            pendingLabel="Refreshing"
          >
            <RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {alerts.isPending ? (
        <Skeleton label="Alerts loading" />
      ) : alerts.isError ? (
        <Notice tone="error">{describeError(alerts.error)}</Notice>
      ) : items.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyText}>
            {noRepo ? (
              <>
                No repository is connected to this project yet.{" "}
                <Link to={settings} className={styles.emptyLink}>
                  Connect one in Settings
                </Link>{" "}
                and its events will appear here.
              </>
            ) : (
              EMPTY[view]
            )}
          </p>
        </div>
      ) : (
        <div className={styles.desk}>
          <div className={styles.queueWrap}>
            <ul className={styles.queue} aria-label="Alert queue">
              {items.map((alert) => {
                const state = getAlertState(alert);
                const active = selected?.id === alert.id;
                const delivery = state === "approved" ? getDeliverySummary(alert) : null;
                return (
                  <li key={alert.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      className={active ? `${styles.row} ${styles.rowActive}` : styles.row}
                      onClick={() => setSelectedId(alert.id)}
                    >
                      <span
                        aria-hidden="true"
                        className={`${styles.rowDot} ${
                          state === "approved"
                            ? styles.dotApproved
                            : state === "failed"
                              ? styles.dotFailed
                              : styles.dotMuted
                        }`}
                      />
                      <span className={styles.rowBody}>
                        <span className={styles.rowTitle}>{alert.title ?? "Untitled event"}</span>
                        <span className={styles.rowMeta}>
                          {alert.repo ?? "Unknown repository"}
                          {alert.author ? ` · ${alert.author}` : ""}
                        </span>
                        {delivery && (
                          <span className={`${styles.rowDelivery} ${DELIVERY_TONE_CLASS[delivery.tone]}`}>
                            {delivery.label}
                          </span>
                        )}
                      </span>
                      <span className={styles.rowAside}>
                        {alert.decision ? (
                          alert.decision.evaluator === "rules" ? (
                            <span
                              className={styles.rowRule}
                              title={alert.decision.rule ? `Matched rule: ${alert.decision.rule.name}` : "Decided by a rule"}
                            >
                              Rule
                            </span>
                          ) : (
                            <span className={styles.rowScore}>{alert.decision.score}</span>
                          )
                        ) : (
                          <span className={styles.rowState}>
                            {state === "failed" ? "Err" : "…"}
                          </span>
                        )}
                        <time
                          className={styles.rowTime}
                          dateTime={alert.receivedAt}
                          title={formatDateTime(alert.receivedAt)}
                        >
                          {formatAgo(alert.receivedAt)}
                        </time>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {alerts.hasNextPage && (
              <div className={styles.more}>
                <Button
                  variant="inverse"
                  onClick={() => void alerts.fetchNextPage()}
                  pending={alerts.isFetchingNextPage}
                  pendingLabel="Loading"
                >
                  Load more
                </Button>
              </div>
            )}
          </div>

          {selected && <AlertInspector alert={selected} noChannel={noChannel} settings={settings} />}
        </div>
      )}
    </>
  );
}

function DeliveryDetails({
  alert,
  noChannel,
  settings,
}: {
  alert: Alert;
  noChannel: boolean;
  settings: string;
}) {
  if (alert.deliveries.length === 0) {
    return (
      <div className={styles.delivery}>
        <p className={styles.deliveryLabel}>Delivery</p>
        <p className={styles.deliveryNotice}>
          {alert.status !== "processed" ? (
            "Waiting for the engine to queue delivery."
          ) : noChannel ? (
            <>
              <strong>Not sent.</strong> No notification channel is connected.{" "}
              <Link to={settings} className={styles.deliveryLink}>
                Connect Slack in Settings
              </Link>
            </>
          ) : (
            <>
              <strong>Not sent.</strong> No delivery was recorded for this alert. Alerts approved before
              Slack was connected are not sent automatically.
            </>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className={styles.delivery}>
      <p className={styles.deliveryLabel}>Delivery</p>
      <ul className={styles.deliveryList}>
        {alert.deliveries.map((d) => {
          const meta =
            d.status === "sent" && d.sentAt
              ? `sent ${formatAgo(d.sentAt)}`
              : d.attempts > 1
                ? `${d.attempts} attempts`
                : d.status === "pending"
                  ? "waiting for delivery"
                  : null;
          const statusClass =
            d.status === "sent"
              ? styles.deliveryBadgeSent
              : d.status === "pending"
                ? styles.deliveryBadgePending
                : styles.deliveryBadgeFailed;
          return (
            <li key={d.id} className={styles.deliveryItem}>
              <div className={styles.deliveryHead}>
                <span className={styles.deliveryChannel}>{channelName(d)}</span>
                <span className={`${styles.deliveryStatus} ${statusClass}`}>
                  {DELIVERY_LABEL[d.status]}
                </span>
              </div>
              {meta && <p className={styles.deliveryMeta}>{meta}</p>}
              {d.error && d.status !== "sent" && <p className={styles.deliveryError}>{d.error}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AlertInspector({
  alert,
  noChannel,
  settings,
}: {
  alert: Alert;
  noChannel: boolean;
  settings: string;
}) {
  const { decision } = alert;
  const state = getAlertState(alert);

  return (
    <aside className={styles.inspector} aria-label="Selected alert details">
      <div className={styles.inspectorTop}>
        <div className={styles.badges}>
          {state === "failed" ? (
            <span className={`${styles.badge} ${styles.failed}`}>Failed</span>
          ) : decision ? (
            <>
              <span
                className={`${styles.badge} ${decision.deliver ? styles.approved : styles.skipped}`}
              >
                {decision.deliver ? "Approved" : "Skipped"}
              </span>
              <span className={`${styles.badge} ${styles[decision.urgency]}`}>
                {URGENCY_LABEL[decision.urgency] ?? decision.urgency} urgency
              </span>
            </>
          ) : (
            <span className={`${styles.badge} ${styles.waiting}`}>Evaluating</span>
          )}
          <span className={styles.type}>{TYPE_LABEL[alert.type] ?? alert.type}</span>
        </div>

        <time
          className={styles.time}
          dateTime={alert.receivedAt}
          title={formatDateTime(alert.receivedAt)}
        >
          {formatDateTime(alert.receivedAt)}
        </time>
      </div>

      <h2 className={styles.inspectorTitle}>
        <span>{alert.title ?? "Untitled event"}</span>
        {alert.url && (
          <a
            href={alert.url}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
            aria-label="Open on GitHub (opens in a new tab)"
          >
            <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
          </a>
        )}
      </h2>

      <dl className={styles.facts}>
        <div>
          <dt>Repository</dt>
          <dd>{alert.repo ?? "Unknown repository"}</dd>
        </div>
        {alert.author && (
          <div>
            <dt>Author</dt>
            <dd>{alert.author}</dd>
          </div>
        )}
        <div>
          <dt>Received</dt>
          <dd>{formatAgo(alert.receivedAt)}</dd>
        </div>
      </dl>

      {decision && (
        <div className={styles.decision}>
          {decision.evaluator === "rules" ? (
            <div className={styles.matchedRule}>
              <span className={styles.scoreLabel}>
                {decision.rule?.id === null ? "Built-in rule" : "Matched rule"}
              </span>
              <strong className={styles.matchedRuleName}>
                {decision.rule?.name ?? "Rules"}
              </strong>
            </div>
          ) : (
            <>
              <div className={styles.scoreRow}>
                <span className={styles.scoreLabel}>{decision.model ?? "AI engine"}</span>
                <span className={styles.scoreValue}>
                  Score <strong>{decision.score}</strong>/100
                </span>
              </div>
              <div className={styles.meterTrack} aria-hidden="true">
                <div
                  className={
                    decision.deliver
                      ? `${styles.meterFill} ${styles.meterFillApproved}`
                      : styles.meterFill
                  }
                  style={{ width: `${Math.min(100, Math.max(0, decision.score))}%` }}
                />
              </div>
            </>
          )}

          <div className={styles.decisionCopy}>
            <p className={styles.summary}>{decision.summary}</p>
            <p className={styles.reason}>{decision.reason}</p>
          </div>
        </div>
      )}

      {state === "approved" && (
        <DeliveryDetails alert={alert} noChannel={noChannel} settings={settings} />
      )}

      {state === "failed" && (
        <p className={styles.errorText}>
          {alert.error ?? "Something went wrong while evaluating this event."}
        </p>
      )}
      {state === "waiting" && (
        <p className={styles.waitingText}>
          Waiting for evaluation to finish. Refresh in a moment to see the decision.
        </p>
      )}
    </aside>
  );
}
