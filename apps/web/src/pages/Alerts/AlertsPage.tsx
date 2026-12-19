import { signalViewSchema, type SignalView } from "@bother-me-not/contracts";
import { ExternalLink, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "../../components/ui/Button";
import { Notice } from "../../components/ui/Notice";
import { Skeleton } from "../../components/ui/Skeleton";
import type { Alert } from "../../lib/alerts";
import { describeError } from "../../lib/api";
import { formatAgo, formatDateTime } from "../../lib/format";
import { useAlerts, useConnections } from "../../lib/queries";
import { useCurrentProject } from "../Project/ProjectLayout";
import styles from "./Alerts.module.css";

const VIEWS: { value: SignalView; label: string }[] = [
  { value: "all", label: "All" },
  { value: "delivered", label: "Delivered" },
  { value: "skipped", label: "Skipped" },
  { value: "failed", label: "Failed" },
];

const EMPTY: Record<SignalView, string> = {
  all: "Nothing has come in yet. Events from connected repositories appear here as they arrive.",
  delivered: "No events were judged worth delivering yet.",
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

function getAlertState(alert: Alert): "failed" | "delivered" | "skipped" | "waiting" {
  if (alert.status === "failed") return "failed";
  if (!alert.decision) return "waiting";
  return alert.decision.deliver ? "delivered" : "skipped";
}

export function AlertsPage() {
  const project = useCurrentProject();
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const parsedView = signalViewSchema.safeParse(params.get("view"));
  const view: SignalView = parsedView.success ? parsedView.data : "all";

  const alerts = useAlerts(project.id, view);
  const connections = useConnections(project.id);
  const items = alerts.data?.pages.flatMap((p) => p.signals) ?? [];
  const noRepo = connections.isSuccess && connections.data.length === 0;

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

  const deliveredCount = items.filter((a) => getAlertState(a) === "delivered").length;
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
                    <dt>Delivered</dt>
                    <dd className={styles.signalValue}>{deliveredCount}</dd>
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
                <Link to={`/dashboard/projects/${project.id}/settings`} className={styles.emptyLink}>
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
                          state === "delivered"
                            ? styles.dotDelivered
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
                      </span>
                      <span className={styles.rowAside}>
                        {alert.decision ? (
                          <span className={styles.rowScore}>{alert.decision.score}</span>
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

          {selected && <AlertInspector alert={selected} />}
        </div>
      )}
    </>
  );
}

function AlertInspector({ alert }: { alert: Alert }) {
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
                className={`${styles.badge} ${decision.deliver ? styles.delivered : styles.skipped}`}
              >
                {decision.deliver ? "Delivered" : "Skipped"}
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
          <div className={styles.scoreRow}>
            <span className={styles.scoreLabel}>
              {decision.evaluator === "ai" ? (decision.model ?? "AI engine") : "Rules"}
            </span>
            <span className={styles.scoreValue}>
              Score <strong>{decision.score}</strong>/100
            </span>
          </div>
          <div className={styles.meterTrack} aria-hidden="true">
            <div
              className={
                decision.deliver ? `${styles.meterFill} ${styles.meterFillDelivered}` : styles.meterFill
              }
              style={{ width: `${Math.min(100, Math.max(0, decision.score))}%` }}
            />
          </div>

          <div className={styles.decisionCopy}>
            <p className={styles.summary}>{decision.summary}</p>
            <p className={styles.reason}>{decision.reason}</p>
          </div>
        </div>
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
