import { BellOff, BellRing } from "lucide-react";
import { Link } from "react-router";
import styles from "./Brand.module.css";

const SIZES = {
  sm: { chip: 28, icon: 16 }, // sidebar & nav
  md: { chip: 32, icon: 18 }, // page headers
  lg: { chip: 40, icon: 22 }, // landing footer
} as const;

interface BrandProps {
  size?: keyof typeof SIZES;
  /** 404 uses the muted bell. */
  muted?: boolean;
  /** In-page anchor (e.g. "#top"); otherwise links to the landing route. */
  href?: string;
}

export function Brand({ size = "md", muted = false, href }: BrandProps) {
  const { chip, icon } = SIZES[size];
  const Icon = muted ? BellOff : BellRing;

  const content = (
    <>
      <span className={muted ? `${styles.chip} ${styles.chipMuted}` : styles.chip} style={{ width: chip, height: chip }}>
        <Icon size={icon} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className={styles.word}>Bother Me Not</span>
    </>
  );

  const className = `${styles.brand} ${styles[size]}`;
  return href ? (
    <a href={href} className={className} aria-label="Bother Me Not home">
      {content}
    </a>
  ) : (
    <Link to="/" className={className} aria-label="Bother Me Not home">
      {content}
    </Link>
  );
}
