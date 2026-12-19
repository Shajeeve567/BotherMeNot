import { upsertNotificationChannelSchema } from "@bother-me-not/contracts";
import { Hash } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { ConfirmButton } from "../../components/ui/ConfirmButton";
import { controlClass, Field } from "../../components/ui/Field";
import { Notice } from "../../components/ui/Notice";
import { Panel } from "../../components/ui/Panel";
import { Skeleton } from "../../components/ui/Skeleton";
import { ApiError, describeError } from "../../lib/api";
import { formatDate } from "../../lib/format";
import type { NotificationChannel } from "../../lib/notifications";
import { useChannels, useRemoveChannel, useSaveChannel, useTestChannel } from "../../lib/queries";
import { serverFieldErrors, validate, type FieldErrors } from "../../lib/validate";
import styles from "./Settings.module.css";

const TYPE = "slack";
const DESCRIPTION =
  "Alerts the AI decides are worth interrupting you for are posted to a Slack channel through an incoming webhook.";

export function SlackSection({ projectId }: { projectId: string }) {
  const query = useChannels(projectId);
  const saved = query.data?.find((c) => c.channelType === TYPE) ?? null;

  return (
    <Panel eyebrow="Notifications" title="Slack" description={DESCRIPTION}>
      {query.isPending ? (
        <Skeleton label="Slack connection loading" />
      ) : query.isError ? (
        <Notice tone="error">{describeError(query.error)}</Notice>
      ) : (
        // Remount when the saved channel changes, so the form starts from it and the URL field clears.
        <SlackForm key={saved?.updatedAt ?? "none"} projectId={projectId} saved={saved} />
      )}
    </Panel>
  );
}

function SlackForm({ projectId, saved }: { projectId: string; saved: NotificationChannel | null }) {
  const save = useSaveChannel(projectId, TYPE);
  const remove = useRemoveChannel(projectId, TYPE);
  const test = useTestChannel(projectId, TYPE);

  const [secret, setSecret] = useState("");
  const [label, setLabel] = useState(saved?.label ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});

  // The API can't change the label alone yet, so any save needs the webhook URL.
  const dirty = secret.trim() !== "";

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const checked = validate(upsertNotificationChannelSchema, { secret, label: label.trim() || null });
    if ("errors" in checked) return setErrors(checked.errors);

    setErrors({});
    test.reset();
    save.mutate(checked.data, {
      onError: (err) => {
        const fields = serverFieldErrors(err);
        // The Slack URL check runs on the server and answers 400 with one message: show it on the field.
        if (Object.keys(fields).length === 0 && err instanceof ApiError && err.status === 400) {
          fields.secret = err.message;
        }
        setErrors(fields);
      },
    });
  };

  const failed = save.isError ? save.error : remove.isError ? remove.error : test.isError ? test.error : null;
  const formError = failed && Object.keys(errors).length === 0 ? describeError(failed) : null;

  return (
    <form onSubmit={onSubmit} noValidate className={styles.form}>
      <div className={styles.status}>
        {saved ? (
          <>
            <Hash size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>
              <strong>Connected</strong>
              {saved.label && <> · {saved.label}</>} · webhook{" "}
              <code aria-label={`ending in ${saved.secretHint}`}>••••{saved.secretHint}</code>
              <span className={styles.statusMeta}> · updated {formatDate(saved.updatedAt)}</span>
            </span>
          </>
        ) : (
          <span>Not connected. Alerts are decided but not sent anywhere.</span>
        )}
      </div>

      <Field
        label="Webhook URL"
        error={errors.secret}
        hint={
          saved
            ? "Paste the webhook URL again to change the channel or label. Leave blank to keep the current one."
            : "In Slack, create an app with Incoming Webhooks and copy the URL. Stored encrypted and never shown again."
        }
      >
        {(control) => (
          <input
            {...control}
            type="password"
            className={controlClass}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={saved ? `••••${saved.secretHint}` : "https://hooks.slack.com/services/…"}
            maxLength={500}
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
            spellCheck={false}
          />
        )}
      </Field>

      <Field label="Label" error={errors.label} hint="Optional. What you call this channel, e.g. #alerts.">
        {(control) => (
          <input
            {...control}
            className={controlClass}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="#alerts"
            maxLength={80}
            autoComplete="off"
          />
        )}
      </Field>

      {formError && <Notice tone="error">{formError}</Notice>}
      {test.data &&
        (test.data.sent ? (
          <Notice tone="success" onDismiss={() => test.reset()}>
            Test message sent. Check your Slack channel.
          </Notice>
        ) : (
          <Notice tone="error" onDismiss={() => test.reset()}>
            {test.data.reason}
          </Notice>
        ))}

      <div className={styles.actions}>
        {saved && (
          <>
            <ConfirmButton
              variant="secondary"
              confirmLabel="Confirm: disconnect"
              pending={remove.isPending}
              pendingLabel="Disconnecting…"
              onConfirm={() => remove.mutate()}
            >
              Disconnect
            </ConfirmButton>
            <Button variant="secondary" onClick={() => test.mutate()} pending={test.isPending} pendingLabel="Sending…">
              Send test message
            </Button>
          </>
        )}
        <Button type="submit" disabled={!dirty} pending={save.isPending} pendingLabel="Saving…">
          {saved ? "Save changes" : "Connect Slack"}
        </Button>
      </div>
    </form>
  );
}
