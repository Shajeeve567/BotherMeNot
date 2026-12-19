import { ArrowLeft, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import styles from "./PageHeader.module.css";

interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  back?: { to: string; label: string };
  eyebrow?: string;
  Icon?: LucideIcon;
}

export function PageHeader({ title, subtitle, back, eyebrow }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      <title>{`${title} · Bother Me Not`}</title>
      {back && (
        <Link to={back.to} className={styles.back}>
          <ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />
          <span>{back.label}</span>
        </Link>
      )}
      <div className={styles.heading}>
        {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
        <h1 className={styles.title}>{title}</h1>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
    </header>
  );
}
