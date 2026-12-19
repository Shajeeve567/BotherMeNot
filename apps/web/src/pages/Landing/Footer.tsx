import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router";
import { Brand } from "../../components/Brand";
import { GithubIcon } from "../../components/GithubIcon";
import { REPO_URL } from "../../lib/links";
import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.grid}>
          <div className={styles.about}>
            <Brand size="md" href="#top" />
            <p className={styles.blurb}>
              A developer notification filter between GitHub and Slack. Only the events worth an
              interruption reach you.
            </p>
          </div>

          <nav className={styles.column} aria-labelledby="footer-product">
            <span id="footer-product" className={styles.heading}>
              Product
            </span>
            <a href="#how" className={styles.link}>
              How it works
            </a>
            <a href="#integrations" className={styles.link}>
              Pipeline
            </a>
            <Link to="/signin" className={styles.link}>
              Get started
            </Link>
          </nav>

          <nav className={styles.column} aria-labelledby="footer-project">
            <span id="footer-project" className={styles.heading}>
              Project
            </span>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={styles.link}>
              GitHub
              <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </nav>
        </div>

        <div className={styles.bottom}>
          <span className={styles.copyright}>© 2026 bother-me-not</span>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub repository"
            className={styles.iconLink}
          >
            <GithubIcon size={18} strokeWidth={1.75} />
          </a>
        </div>
      </div>
    </footer>
  );
}
