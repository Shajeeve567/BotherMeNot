import { KeyRound, Layers, ShieldCheck } from "lucide-react";
import landing from "./Landing.module.css";
import styles from "./Integrations.module.css";

const GUARANTEES = [
  {
    Icon: Layers,
    title: "Isolated project workspaces",
    body: "Each project owns its repositories, AI context, rules, alert history, and Slack channel.",
  },
  {
    Icon: KeyRound,
    title: "Bring your own model",
    body: "Store a Google, Anthropic, or OpenAI key per project. Keys are write-only and encrypted at rest with AES-256-GCM.",
  },
  {
    Icon: ShieldCheck,
    title: "Verified webhooks and retries",
    body: "GitHub deliveries are checked with HMAC signatures, deduplicated, and processed on BullMQ with backoff.",
  },
];

export function Integrations() {
  return (
    <section
      id="integrations"
      className={`${landing.section} ${landing.sectionRule}`}
      aria-labelledby="integrations-heading"
    >
      <div className={styles.layout}>
        <div className={styles.left}>
          <div className={landing.sectionHead}>
            <h2 id="integrations-heading" className={landing.h2}>
              Sits quietly between GitHub and Slack
            </h2>
            <p className={landing.sub}>
              Whether an event runs through a rule or an AI model, it returns the exact same shape.
              You can always inspect why something reached you or stayed silent.
            </p>
          </div>

          <ul className={styles.guarantees}>
            {GUARANTEES.map(({ Icon, title, body }) => (
              <li key={title} className={styles.guarantee}>
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" className={styles.gIcon} />
                <div>
                  <h3 className={styles.gTitle}>{title}</h3>
                  <p className={styles.gBody}>{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <aside className={styles.contractCard} aria-label="Sample decision output">
          <div className={styles.contractHead}>
            <span className={styles.contractTitle}>Decision output</span>
            <span className={styles.contractTag}>Sample</span>
          </div>
          <pre className={styles.code}>
            <code>{`{
  "deliver": true,
  "urgency": "high",
  "score": 94,
  "summary": "Release pipeline failed on main",
  "reason": "Blocking CI failure on the production branch after the migration step.",
  "evaluator": "ai"
}`}</code>
          </pre>
          <div className={styles.contractFoot}>
            <span className={styles.footDot} aria-hidden="true" />
            <span>Same contract for AI evaluations and deterministic rules</span>
          </div>
        </aside>
      </div>
    </section>
  );
}
