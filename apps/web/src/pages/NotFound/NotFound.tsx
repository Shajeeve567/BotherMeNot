import { BellOff } from "lucide-react";
import { Brand } from "../../components/Brand";
import { MetaFooter } from "../../components/MetaFooter";
import { PillLink } from "../../components/PillLink";
import { SurfaceBackdrop } from "../../components/SurfaceBackdrop";
import styles from "./NotFound.module.css";

export function NotFound() {
  return (
    <div className={styles.page}>
      <title>Not found · Bother Me Not</title>
      <SurfaceBackdrop variant="signal" />

      <header className={styles.header}>
        <Brand size="sm" muted />
      </header>

      <main className={styles.main}>
        <div className={styles.codeRow} aria-hidden="true">
          <BellOff size={28} strokeWidth={1.75} className={styles.codeIcon} />
          <p className={styles.code}>404</p>
        </div>

        <h1 className={styles.title}>This notification went nowhere</h1>
        <p className={styles.body}>
          The page you asked for was skipped because it does not exist here.
        </p>

        <div className={styles.actions}>
          <PillLink variant="ink" to="/">
            Back to home
          </PillLink>
          <PillLink variant="outline" to="/dashboard">
            Open dashboard
          </PillLink>
        </div>
      </main>

      <MetaFooter right="Error 404 · Route not found" className={styles.footer} />
    </div>
  );
}
