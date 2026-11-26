import { BellOff, BellRing } from "lucide-react";
import { PillLink } from "../../components/PillLink";
import { REPO_URL } from "../../lib/links";
import { DemoCard } from "./DemoCard";
import landing from "./Landing.module.css";
import styles from "./Hero.module.css";

export function Hero() {
  return (
    <main className={styles.hero}>
      {/* Decorations: hidden below 1100px */}
      <div aria-hidden="true" className={`${landing.deco} ${styles.buzzer}`}>
        <BellRing size={56} strokeWidth={2.75} />
      </div>
      <div aria-hidden="true" className={`${landing.deco} ${styles.chip} ${styles.chipMuted}`} style={{ left: 24, top: 52, rotate: "-6deg" }}>
        <BellOff size={18} strokeWidth={2.75} />
        <span>CI · build #482 passed</span>
      </div>
      <div aria-hidden="true" className={`${landing.deco} ${styles.chip} ${styles.chipSignal}`} style={{ right: 24, top: 290, rotate: "-3deg" }}>
        <BellRing size={18} strokeWidth={2.75} />
        <span>Review requested on #312</span>
      </div>
      <div aria-hidden="true" className={`${landing.deco} ${styles.chip} ${styles.chipFaint}`} style={{ left: 28, top: 420, rotate: "3deg" }}>
        <BellOff size={18} strokeWidth={2.75} />
        <span>Bot comment on #89</span>
      </div>

      <h1 className={styles.wordmark}>{"BOTHER\nME NOT"}</h1>
      <p className={styles.tagline}>See what’s important.</p>
      <p className={styles.body}>
        A thoughtful filter for your developer notifications. It decides, per event, whether it’s actually worth
        interrupting you.
      </p>

      <div className={styles.actions}>
        <PillLink variant="ink" to="/signin">
          Get started <span aria-hidden="true">→</span>
        </PillLink>
        <PillLink variant="ghost" href={REPO_URL}>
          View on GitHub <span aria-hidden="true">↗</span>
        </PillLink>
      </div>

      <DemoCard />
    </main>
  );
}
