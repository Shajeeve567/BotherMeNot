import { BellOff, BellRing } from "lucide-react";
import { useId, useState } from "react";
import styles from "./DemoCard.module.css";

interface DemoEvent {
  title: string;
  meta: string;
  /** Whether the filter thinks it's worth interrupting for. */
  worthIt: boolean;
}

const EVENTS: DemoEvent[] = [
  { title: "Review requested on #312", meta: "maya · api-service", worthIt: true },
  { title: "CI · build #482 passed", meta: "github-actions · api-service", worthIt: false },
  { title: "Bot comment on issue #89", meta: "dependabot · web-client", worthIt: false },
  { title: "Production deployment failed", meta: "github-actions · infrastructure", worthIt: true },
];

type Tab = "all" | "ping" | "filtered";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All events" },
  { id: "ping", label: "Worth a ping" },
  { id: "filtered", label: "Filtered" },
];

/** The hero's "live demo": a small, fully client-side preview of what the filter does. */
export function DemoCard() {
  const id = useId();
  const [filterOn, setFilterOn] = useState(true);
  const [tab, setTab] = useState<Tab>("all");

  // With the filter off, everything gets through: that is the noise it exists to remove.
  const pings = (e: DemoEvent) => !filterOn || e.worthIt;
  const pingCount = EVENTS.filter(pings).length;
  const shown = EVENTS.filter((e) => (tab === "all" ? true : tab === "ping" ? pings(e) : !pings(e)));

  return (
    <section className={styles.card} aria-label="Live demo of the notification filter">
      <div className={styles.chrome}>
        <span aria-hidden="true" className={styles.dots}>
          <span />
          <span />
          <span />
        </span>
        <span className={styles.address}>bother-me-not / live demo</span>
        <span aria-hidden="true" className={styles.chromeArrow}>
          ↗
        </span>
      </div>

      <div className={styles.body}>
        <div className={styles.intro}>
          <div>
            <h2 className={styles.title}>Less noise. More actual work.</h2>
            <p className={styles.hint}>Try the filter. See what makes the cut.</p>
          </div>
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
        </div>

        <dl className={styles.stats}>
          <div>
            <dt>events received</dt>
            <dd>{EVENTS.length}</dd>
          </div>
          <div>
            <dt>worth a ping</dt>
            <dd>{pingCount}</dd>
          </div>
          <div>
            <dt>quietly filtered</dt>
            <dd>{EVENTS.length - pingCount}</dd>
          </div>
        </dl>

        <div role="tablist" aria-label="Notification events" className={styles.tabs}>
          {TABS.map((t) => (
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
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className={styles.panel}>
          {shown.length === 0 ? (
            <p className={styles.empty}>{filterOn ? "Nothing here." : "Nothing is filtered while the filter is off."}</p>
          ) : (
            <ul className={styles.rows}>
              {shown.map((e) => {
                const ping = pings(e);
                const Icon = ping ? BellRing : BellOff;
                return (
                  <li key={e.title} className={styles.row}>
                    <span className={ping ? `${styles.icon} ${styles.iconPing}` : styles.icon}>
                      <Icon size={18} strokeWidth={2.5} aria-hidden="true" />
                    </span>
                    <span className={styles.text}>
                      <span className={styles.rowTitle}>{e.title}</span>
                      <span className={styles.rowMeta}>{e.meta}</span>
                    </span>
                    <span className={ping ? `${styles.badge} ${styles.badgePing}` : styles.badge}>
                      {ping ? "PING ↗" : "FILTERED"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <p className={styles.footer} aria-live="polite">
          {filterOn ? "● Focus protected. The rest can wait." : "○ Filter off. Every event interrupts you."}
        </p>
      </div>
    </section>
  );
}
