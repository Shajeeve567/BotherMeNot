import { ArrowRight, ArrowUpRight } from "lucide-react";
import { PillLink } from "../../components/PillLink";
import { REPO_URL } from "../../lib/links";
import { DemoCard } from "./DemoCard";
import styles from "./Hero.module.css";

export function Hero() {
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.inner}>
        <div className={styles.copy}>
          <h1 id="hero-title" className={styles.wordmark}>
            Bother
            <br />
            Me Not
          </h1>
          <p className={styles.tagline}>See what’s important</p>
          <p className={styles.body}>
            A notification filter between GitHub and Slack. Every event is scored on its own, and
            only the ones worth an interruption reach your channel.
          </p>

          <div className={styles.actions}>
            <PillLink variant="ink" to="/signin">
              Get started
              <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </PillLink>
            <PillLink variant="outline" href={REPO_URL}>
              View on GitHub
              <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </PillLink>
          </div>
        </div>

        <div className={styles.visual}>
          <DemoCard />
        </div>
      </div>
    </section>
  );
}
