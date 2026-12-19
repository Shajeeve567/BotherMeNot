import { Link } from "react-router";
import { ConfirmButton } from "../../components/ui/ConfirmButton";
import { Notice } from "../../components/ui/Notice";
import { Panel } from "../../components/ui/Panel";
import { Skeleton } from "../../components/ui/Skeleton";
import { describeError } from "../../lib/api";
import { formatAgo } from "../../lib/format";
import { useClearProjectContext, useProjectContext } from "../../lib/queries";
import { useCurrentProject } from "./ProjectLayout";
import styles from "./ProjectPages.module.css";

export function AiContextPage() {
  const project = useCurrentProject();
  const learned = useProjectContext(project.id);
  const clear = useClearProjectContext(project.id);

  return (
    <>
      <title>{`${project.name} AI context · Bother Me Not`}</title>

      <Panel
        eyebrow="You wrote"
        title="Project context"
        description="Used in every evaluation for this project, so the AI knows what matters here."
      >
        {project.aiContext ? (
          <p className={styles.quote}>{project.aiContext}</p>
        ) : (
          <p className={styles.muted}>
            Nothing written yet. Add what this project is about so the AI knows what matters here.
          </p>
        )}
        <div>
          <Link to={`/dashboard/projects/${project.id}/settings`} className={styles.link}>
            {project.aiContext ? "Edit in Settings" : "Add in Settings"}
          </Link>
        </div>
      </Panel>

      <Panel
        eyebrow="Learned"
        title="Learned by the AI"
        description="Facts the AI has picked up from this project's events. They are added to every evaluation."
      >
        {learned.isPending ? (
          <Skeleton label="Learned context loading" />
        ) : learned.isError ? (
          <Notice tone="error">{describeError(learned.error)}</Notice>
        ) : learned.data?.context ? (
          <>
            <p className={styles.quote}>{learned.data.context}</p>
            {learned.data.updatedAt && (
              <p className={styles.muted}>Updated {formatAgo(learned.data.updatedAt)}</p>
            )}
            {clear.isError && <Notice tone="error">{describeError(clear.error)}</Notice>}
            <div>
              <ConfirmButton
                confirmLabel="Click again to reset"
                pending={clear.isPending}
                pendingLabel="Resetting…"
                variant="secondary"
                onConfirm={() => clear.mutate()}
              >
                Reset learned context
              </ConfirmButton>
            </div>
          </>
        ) : (
          <p className={styles.muted}>
            Nothing learned yet. The AI saves a note here when it picks up a lasting fact from this project's events.
          </p>
        )}
      </Panel>
    </>
  );
}
