import {
  ArrowLeft,
  BellRing,
  Brain,
  CircleHelp,
  LayoutGrid,
  Plug,
  Send,
  Settings,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { NavLink, Outlet, useMatch } from "react-router";
import { Brand } from "../../components/Brand";
import { SurfaceBackdrop } from "../../components/SurfaceBackdrop";
import { REPO_URL } from "../../lib/links";
import { AccountMenu } from "./AccountMenu";
import styles from "./Dashboard.module.css";

interface NavItem {
  to: string;
  label: string;
  Icon: LucideIcon;
  end?: boolean;
}

const APP_ITEMS: NavItem[] = [
  { to: "/dashboard/connectors", label: "Connectors", Icon: Plug },
  { to: "/dashboard/projects", label: "Projects", Icon: LayoutGrid, end: true },
];

const projectItems = (base: string): NavItem[] => [
  { to: base, label: "Alerts", Icon: BellRing, end: true },
  { to: `${base}/context`, label: "AI context", Icon: Brain },
  { to: `${base}/rules`, label: "Rules", Icon: SlidersHorizontal },
  { to: `${base}/deliveries`, label: "Deliveries", Icon: Send },
  { to: `${base}/settings`, label: "Settings", Icon: Settings },
];

/** Full-viewport triage desk shell: ink sidebar on desktop, bottom bar on mobile. */
export function DashboardLayout() {
  const inProject = useMatch("/dashboard/projects/:projectId/*");
  const projectId = inProject?.params.projectId;
  const items = projectId ? projectItems(`/dashboard/projects/${encodeURIComponent(projectId)}`) : APP_ITEMS;

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar} aria-label="Primary navigation">
        <div className={styles.sidebarBrand}>
          <Brand size="sm" />
        </div>

        <nav aria-label={projectId ? "Project navigation" : "Workspace navigation"} className={styles.nav}>
          {projectId && (
            <NavLink to="/dashboard/projects" end className={styles.backLink}>
              <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>All projects</span>
            </NavLink>
          )}

          <p className={styles.sectionLabel}>{projectId ? "Project" : "Workspace"}</p>

          <div className={styles.navGroup}>
            {items.map(({ to, label, Icon, end }) => (
              <NavLink
                key={label}
                to={to}
                end={end}
                className={({ isActive }) => (isActive ? `${styles.navItem} ${styles.navItemActive}` : styles.navItem)}
              >
                <Icon size={16} strokeWidth={1.75} aria-hidden="true" className={styles.navIcon} />
                <span className={styles.navLabel}>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>

        <div className={styles.sidebarFoot}>
          <a href={`${REPO_URL}#readme`} target="_blank" rel="noopener noreferrer" className={styles.helpRow}>
            <CircleHelp size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Documentation</span>
          </a>
          <AccountMenu placement="sidebar" />
        </div>
      </aside>

      <header className={styles.mobileBar}>
        <Brand size="sm" />
        <div className={styles.mobileActions}>
          <a
            href={`${REPO_URL}#readme`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Documentation"
            className={styles.mobileIconBtn}
          >
            <CircleHelp size={18} strokeWidth={1.75} aria-hidden="true" />
          </a>
          <AccountMenu placement="topbar" />
        </div>
      </header>

      <main aria-label="Application workspace" className={styles.main}>
        <SurfaceBackdrop variant="workspace" />
        <div className={styles.canvas}>
          <Outlet />
        </div>
      </main>

      <nav aria-label={projectId ? "Project" : "Workspace"} className={styles.mobileDock}>
        {projectId && (
          <NavLink to="/dashboard/projects" end aria-label="All projects" title="All projects" className={styles.dockItem}>
            <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          </NavLink>
        )}
        {items.map(({ to, label, Icon, end }) => (
          <NavLink
            key={label}
            to={to}
            end={end}
            aria-label={label}
            title={label}
            className={({ isActive }) => (isActive ? `${styles.dockItem} ${styles.dockItemActive}` : styles.dockItem)}
          >
            <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
