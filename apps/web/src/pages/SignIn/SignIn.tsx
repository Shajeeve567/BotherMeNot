import { ArrowRight, ArrowUpRight, BellRing, ShieldCheck } from "lucide-react";
import { Brand } from "../../components/Brand";
import { GithubIcon } from "../../components/GithubIcon";
import { MetaFooter } from "../../components/MetaFooter";
import { SurfaceBackdrop } from "../../components/SurfaceBackdrop";
import { GITHUB_LOGIN_URL } from "../../lib/api";
import { REPO_URL } from "../../lib/links";
import styles from "./SignIn.module.css";

export function SignIn() {
  return (
    <div className={styles.page}>
      <title>Sign in · Bother Me Not</title>
      <SurfaceBackdrop variant="signal" />

      <header className={styles.header}>
        <Brand size="sm" />
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={styles.repoLink}>
          <span>GitHub</span>
          <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
        </a>
      </header>

      <main className={styles.main}>
        <section className={styles.pitch}>
          <h1 className={styles.title}>Make the noise wait</h1>
          <p className={styles.lede}>
            Connect GitHub and decide what earns your attention before it interrupts your day.
          </p>

          <div className={styles.events} aria-label="Sample events">
            <div className={styles.event}>
              <span className={styles.dotMuted} aria-hidden="true" />
              <span className={styles.eventText}>CI build #482 passed</span>
              <span className={styles.tag}>Skipped</span>
            </div>
            <div className={`${styles.event} ${styles.eventSent}`}>
              <span className={styles.dotSignal} aria-hidden="true" />
              <span className={styles.eventText}>Review requested on #312</span>
              <span className={styles.tag}>Delivered</span>
            </div>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="signin-heading">
          <div className={styles.cardTop}>
            <div className={styles.tile}>
              <BellRing size={20} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h2 id="signin-heading" className={styles.cardTitle}>
              Sign in to Bother Me Not
            </h2>
            <p className={styles.cardBody}>
              Use your GitHub account to connect repositories and manage your project filters.
            </p>
          </div>

          {/* Full-page navigation: the API redirects to GitHub, then back to /dashboard. */}
          <a href={GITHUB_LOGIN_URL} className={styles.githubButton}>
            <GithubIcon size={18} strokeWidth={1.75} />
            <span>Continue with GitHub</span>
            <ArrowRight className={styles.arrow} size={16} strokeWidth={1.75} aria-hidden="true" />
          </a>

          <p className={styles.legal}>
            By continuing, you allow Bother Me Not to read the GitHub activity needed to filter your
            notifications.{" "}
            <a href={`${REPO_URL}#readme`} target="_blank" rel="noopener noreferrer">
              Learn more
            </a>
          </p>

          <div className={styles.secure}>
            <span>OAuth connection via GitHub</span>
            <ShieldCheck className={styles.secureIcon} size={16} strokeWidth={1.75} aria-hidden="true" />
          </div>
        </section>
      </main>

      <MetaFooter right="Only the signal reaches you" className={styles.footer} />
    </div>
  );
}
