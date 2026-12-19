import { ArrowRight, BellRing, Funnel, Webhook } from "lucide-react";
import landing from "./Landing.module.css";
import styles from "./HowItWorks.module.css";

const STEPS = [
  {
    Icon: Webhook,
    stage: "Ingest",
    title: "Connect GitHub",
    body: "Install the GitHub App on the repositories you care about. Pull requests, reviews, comments, and CI runs arrive as HMAC-verified webhooks.",
  },
  {
    Icon: Funnel,
    stage: "Evaluate",
    title: "Judge each event",
    body: "Deterministic rules run where no model is needed. Everything else is scored by the AI engine against your project context, from 0 to 100.",
  },
  {
    Icon: BellRing,
    stage: "Deliver",
    title: "Ping only what matters",
    body: "Approved events go straight to your Slack channel via BullMQ with retries. Everything else stays in the project alert history with the reason.",
  },
];

const PIPELINE = [
  "GitHub App webhook",
  "Verify & dedupe",
  "Rules or AI queue",
  "Decision contract",
  "Slack & alert log",
];

export function HowItWorks() {
  return (
    <section id="how" className={`${landing.section} ${landing.sectionRule}`} aria-labelledby="how-heading">
      <div className={landing.sectionHead}>
        <h2 id="how-heading" className={landing.h2}>
          Every event is judged before it reaches you
        </h2>
        <p className={landing.sub}>
          Most tools deliver everything and leave the muting to you. Bother Me Not decides first,
          so your channel only carries work that needs attention.
        </p>
      </div>

      <ol className={styles.rail}>
        {STEPS.map(({ Icon, stage, title, body }) => (
          <li key={title} className={styles.step}>
            <div className={styles.stepMeta}>
              <Icon size={18} strokeWidth={1.75} aria-hidden="true" className={styles.icon} />
              <span className={styles.stage}>{stage}</span>
            </div>
            <h3 className={styles.title}>{title}</h3>
            <p className={styles.body}>{body}</p>
          </li>
        ))}
      </ol>

      <div className={styles.pipeline} aria-label="Event processing pipeline">
        {PIPELINE.map((node, i) => (
          <span key={node} className={styles.nodeWrap}>
            <span className={i === 3 ? `${styles.node} ${styles.nodeActive}` : styles.node}>{node}</span>
            {i < PIPELINE.length - 1 && (
              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" className={styles.arrow} />
            )}
          </span>
        ))}
      </div>
    </section>
  );
}
