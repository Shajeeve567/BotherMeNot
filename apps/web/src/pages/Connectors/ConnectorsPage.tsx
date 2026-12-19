import { ArrowRight, GitBranch, ListChecks, MessageSquare } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { GithubIcon } from "../../components/GithubIcon";
import { PageHeader } from "../Dashboard/PageHeader";
import page from "../Dashboard/WorkspacePage.module.css";
import styles from "./Connectors.module.css";

interface Connector {
  id: string;
  name: string;
  role: "Source" | "Destination";
  blurb: string;
  icon: ReactNode;
  /** Where the card goes. Connectors without a route are not available yet. */
  to?: string;
}

const CONNECTORS: Connector[] = [
  {
    id: "github",
    name: "GitHub",
    role: "Source",
    blurb: "Issues, pull requests, comments, and CI checks from your repositories.",
    icon: <GithubIcon size={18} strokeWidth={1.75} />,
    to: "/dashboard/projects",
  },
  {
    id: "slack",
    name: "Slack",
    role: "Destination",
    blurb: "Send approved alerts to a channel via incoming webhook. Configure inside a project.",
    icon: <MessageSquare size={18} strokeWidth={1.75} aria-hidden="true" />,
    to: "/dashboard/projects",
  },
  {
    id: "gitlab",
    name: "GitLab",
    role: "Source",
    blurb: "Merge requests and pipeline events.",
    icon: <GitBranch size={18} strokeWidth={1.75} aria-hidden="true" />,
  },
  {
    id: "linear",
    name: "Linear",
    role: "Source",
    blurb: "Issue updates and cycle changes.",
    icon: <ListChecks size={18} strokeWidth={1.75} aria-hidden="true" />,
  },
];

/** First screen after sign-in: where events come from and where alerts go. */
export function ConnectorsPage() {
  return (
    <div className={page.page}>
      <PageHeader
        title="Connectors"
        subtitle="Connect where events come from and where approved alerts are delivered."
      />

      <ul className={styles.grid} aria-label="Connectors">
        {CONNECTORS.map((c) => (
          <li key={c.id}>
            {c.to ? (
              <Link to={c.to} className={styles.card}>
                <Body connector={c} available />
                <span className={styles.open}>
                  Open projects
                  <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                </span>
              </Link>
            ) : (
              <div className={`${styles.card} ${styles.disabled}`} aria-disabled="true">
                <Body connector={c} available={false} />
                <span className={styles.soon}>Not available yet</span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Body({ connector, available }: { connector: Connector; available: boolean }) {
  return (
    <>
      <div className={styles.cardTop}>
        <span className={available ? styles.icon : `${styles.icon} ${styles.iconMuted}`}>
          {connector.icon}
        </span>
        <span className={styles.status}>
          <span
            aria-hidden="true"
            className={available ? `${styles.dot} ${styles.dotOn}` : styles.dot}
          />
          {available ? connector.role : "Planned"}
        </span>
      </div>
      <span className={styles.name}>{connector.name}</span>
      <span className={styles.blurb}>{connector.blurb}</span>
    </>
  );
}
