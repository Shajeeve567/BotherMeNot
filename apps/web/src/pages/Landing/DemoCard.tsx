import { BellOff, BellRing } from "lucide-react";
import { useId, useState } from "react";
import styles from "./DemoCard.module.css";

interface DemoEvent {
  id: string;
  title: string;
  repo: string;
  author: string;
  type: string;
  score: number;
  urgency: "high" | "medium" | "low";
  summary: string;
  reason: string;
  evaluator: "ai" | "rules";
  worthIt: boolean;
}

const EVENTS: DemoEvent[] = [
  {
    id: "deploy",
    title: "Production deployment failed",
    repo: "acme/infrastructure",
    author: "github-actions",
    type: "Check run",
    score: 94,
    urgency: "high",
    summary: "Release pipeline failed on main after migration step",
    reason: "Blocking failure on the production branch; requires immediate attention.",
    evaluator: "ai",
    worthIt: true,
  },
  {
    id: "review",
    title: "Review requested on #312",
    repo: "acme/api-service",
    author: "maya",
    type: "Pull request",
    score: 82,
    urgency: "medium",
    summary: "Maya requested your review on billing webhook retries",
    reason: "Directly assigned to you on an active pull request touching billing.",
    evaluator: "ai",
    worthIt: true,
  },
  {
    id: "ci-pass",
    title: "CI build #482 passed",
    repo: "acme/api-service",
    author: "github-actions",
    type: "Check run",
    score: 8,
    urgency: "low",
    summary: "Routine passing CI check on feature branch",
    reason: "No failure and no state change that needs an interruption.",
    evaluator: "rules",
    worthIt: false,
  },
  {
    id: "bot",
    title: "Dependency note on #89",
    repo: "acme/web-client",
    author: "dependabot",
    type: "Comment",
    score: 14,
    urgency: "low",
    summary: "Automated minor patch bump comment",
    reason: "Low-priority bot comment; kept in alert history instead of Slack.",
    evaluator: "rules",
    worthIt: false,
  },
];

type Tab = "all" | "ping" | "filtered";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ping", label: "Delivered" },
  { id: "filtered", label: "Skipped" },
];

/** Hero interactive demo: toggle the filter and inspect any event's evaluation decision. */
export function DemoCard() {
  const id = useId();
  const [filterOn, setFilterOn] = useState(true);
  const [tab, setTab] = useState<Tab>("all");
  const [selectedId, setSelectedId] = useState<string>(EVENTS[0]?.id ?? "");

  const delivers = (e: DemoEvent) => !filterOn || e.worthIt;
  const deliveredCount = EVENTS.filter(delivers).length;
  const skippedCount = EVENTS.length - deliveredCount;
  const shown = EVENTS.filter((e) => (tab === "all" ? true : tab === "ping" ? delivers(e) : !delivers(e)));
  const selected = shown.find((e) => e.id === selectedId) ?? shown[0] ?? null;

  return (
    <section className={styles.card} aria-label="Sample live filter demo">
      <div className={styles.head}>
        <div className={styles.headCopy}>
          <span className={styles.title}>Filter preview</span>
          <span className={styles.sample}>Sample events</span>
        </div>
        <label className={styles.toggleWrap}>
          <span className={styles.toggleText}>{filterOn ? "Filter on" : "Filter off"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={filterOn}
            aria-label="Filter notifications"
            className={styles.switch}
            onClick={() => setFilterOn((on) => !on)}
          >
            <span className={styles.knob} />
          </button>
        </label>
      </div>

      <dl className={styles.stats}>
        <div className={styles.stat}>
          <dt>Received</dt>
          <dd>{EVENTS.length}</dd>
        </div>
        <div className={styles.stat}>
          <dt>Delivered</dt>
          <dd className={styles.statSignal}>{deliveredCount}</dd>
        </div>
        <div className={styles.stat}>
          <dt>Skipped</dt>
          <dd>{skippedCount}</dd>
        </div>
      </dl>

      <div role="tablist" aria-label="Filter sample events" className={styles.tabs}>
        {TABS.map((t) => {
          const count = t.id === "all" ? EVENTS.length : t.id === "ping" ? deliveredCount : skippedCount;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${id}-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`${id}-panel`}
              className={styles.tab}
              onClick={() => setTab(t.id)}
            >
              <span>{t.label}</span>
              <span className={styles.tabCount}>{count}</span>
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className={styles.panel}>
        {shown.length === 0 ? (
          <p className={styles.empty}>
            {filterOn ? "No sample events in this view" : "Nothing is skipped while the filter is off"}
          </p>
        ) : (
          <ul className={styles.rows}>
            {shown.map((e) => {
              const sent = delivers(e);
              const active = selected?.id === e.id;
              const Icon = sent ? BellRing : BellOff;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    className={active ? `${styles.row} ${styles.rowActive}` : styles.row}
                    onClick={() => setSelectedId(e.id)}
                  >
                    <span aria-hidden="true" className={sent ? `${styles.signalBar} ${styles.signalBarOn}` : styles.signalBar} />
                    <span className={sent ? `${styles.icon} ${styles.iconSent}` : styles.icon}>
                      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <span className={styles.rowBody}>
                      <span className={styles.rowTitle}>{e.title}</span>
                      <span className={styles.rowMeta}>
                        {e.repo} · {e.author}
                      </span>
                    </span>
                    <span className={styles.scoreNum}>{e.score}</span>
                    <span className={sent ? `${styles.verdict} ${styles.verdictSent}` : styles.verdict}>
                      {sent ? "Ping" : "Skip"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {selected && (
        <div className={styles.inspector} aria-live="polite">
          <div className={styles.inspectorTop}>
            <span className={styles.inspectorLabel}>
              <span
                aria-hidden="true"
                className={delivers(selected) ? `${styles.dot} ${styles.dotOn}` : styles.dot}
              />
              {delivers(selected) ? "Sent to Slack" : "Kept quiet in history"}
            </span>
            <span className={styles.inspectorMeta}>
              {selected.type} · {selected.evaluator === "ai" ? "AI" : "Rules"} · score {selected.score}/100
            </span>
          </div>
          <p className={styles.inspectorSummary}>{selected.summary}</p>
          <p className={styles.inspectorReason}>{selected.reason}</p>
          <div className={styles.meterTrack} aria-hidden="true">
            <div
              className={delivers(selected) ? `${styles.meterFill} ${styles.meterFillSignal}` : styles.meterFill}
              style={{ width: `${selected.score}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
