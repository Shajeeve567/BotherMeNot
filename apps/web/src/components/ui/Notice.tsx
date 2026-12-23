import { CircleAlert, CircleCheck, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./Notice.module.css";

interface NoticeProps {
  tone: "error" | "success" | "warning";
  children: ReactNode;
  onDismiss?: () => void;
}

/** Inline banner: errors are announced immediately, successes and warnings politely. */
export function Notice({ tone, children, onDismiss }: NoticeProps) {
  const Icon = tone === "error" ? CircleAlert : tone === "success" ? CircleCheck : TriangleAlert;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`${styles.notice} ${styles[tone]}`}>
      <Icon size={18} strokeWidth={1.75} aria-hidden="true" className={styles.icon} />
      <div className={styles.body}>{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className={styles.dismiss}>
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
