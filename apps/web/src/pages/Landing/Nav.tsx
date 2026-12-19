import { ArrowUpRight, Menu, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { Brand } from "../../components/Brand";
import { REPO_URL } from "../../lib/links";
import styles from "./Nav.module.css";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#integrations", label: "Pipeline" },
];

export function Nav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const wrapRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);

  return (
    <header ref={wrapRef} className={styles.wrap}>
      <nav className={styles.nav} aria-label="Primary">
        <div className={styles.left}>
          <Brand size="sm" href="#top" />
          <div className={styles.links}>
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} className={styles.link}>
                {l.label}
              </a>
            ))}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={styles.link}>
              GitHub
              <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className={styles.right}>
          <Link to="/signin" className={styles.signIn}>
            Sign in
          </Link>
          <Link to="/signin" className={styles.cta}>
            Get started
          </Link>
          <button
            ref={toggleRef}
            type="button"
            className={styles.menuButton}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? (
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Menu size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
      </nav>

      {menuOpen && (
        <div id={menuId} className={styles.mobileMenu}>
          <div className={styles.mobileLinks}>
            {LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className={styles.mobileLink}
                onClick={() => setMenuOpen(false)}
              >
                {l.label}
              </a>
            ))}
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.mobileLink}
              onClick={() => setMenuOpen(false)}
            >
              <span>GitHub</span>
              <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </a>
            <Link to="/signin" className={styles.mobileSignIn} onClick={() => setMenuOpen(false)}>
              Sign in
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
