import {
  ruleInputSchema,
  type RuleAuthor,
  type RuleInput,
  type RuleUrgency,
  type SaveRulesBody,
  type SignalTypeValue,
} from "@bother-me-not/contracts";
import {
  ArrowDown,
  ArrowUp,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button";
import { controlClass } from "../../components/ui/Field";
import { Notice } from "../../components/ui/Notice";
import { Panel } from "../../components/ui/Panel";
import { Skeleton } from "../../components/ui/Skeleton";
import { describeError } from "../../lib/api";
import { useAlerts, usePreviewRules, useRules, useSaveRules } from "../../lib/queries";
import type { RulesPreview, SavedRule } from "../../lib/rules";
import { serverFieldErrors, validate } from "../../lib/validate";
import { useCurrentProject } from "./ProjectLayout";
import styles from "./Rules.module.css";

type DraftEventType = SignalTypeValue;
type DraftAuthorKind = RuleAuthor["kind"];

interface DraftConditions {
  eventTypes: DraftEventType[];
  repo: string;
  authorKind: DraftAuthorKind;
  authorLogin: string;
  label: string;
  text: string;
}

interface DraftRule {
  key: string;
  id?: string;
  name: string;
  enabled: boolean;
  conditions: DraftConditions;
  actionType: "skip" | "deliver";
  urgency: RuleUrgency;
}

const EVENT_OPTIONS: { value: DraftEventType; label: string }[] = [
  { value: "issue_created", label: "Issue opened" },
  { value: "issue_commented", label: "Issue comment" },
  { value: "pr_opened", label: "PR opened" },
  { value: "pr_synchronized", label: "PR updated" },
  { value: "ci_run_failed", label: "CI failed" },
];

const TYPE_LABEL: Record<string, string> = {
  issue_created: "Issue opened",
  issue_commented: "Issue comment",
  pr_opened: "PR opened",
  pr_synchronized: "PR updated",
  ci_run_failed: "CI failed",
  ci_run_succeeded: "CI passed",
};

const URGENCY_LABEL: Record<RuleUrgency, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

const TEMPLATES: {
  label: string;
  description: string;
  create: () => Omit<DraftRule, "key">;
}[] = [
  {
    label: "Ignore bot activity",
    description: "Skip events from [bot] accounts.",
    create: () => ({
      ...blankRule(),
      name: "Ignore bot activity",
      conditions: { ...blankConditions(), authorKind: "bot" },
    }),
  },
  {
    label: "Always deliver failed CI",
    description: "Send failed checks as High urgency.",
    create: () => ({
      ...blankRule(),
      name: "Always deliver failed CI",
      conditions: { ...blankConditions(), eventTypes: ["ci_run_failed"] },
      actionType: "deliver",
      urgency: "high",
    }),
  },
  {
    label: "Deliver security-labeled events",
    description: "Send anything labeled security as High.",
    create: () => ({
      ...blankRule(),
      name: "Deliver security-labeled events",
      conditions: { ...blankConditions(), label: "security" },
      actionType: "deliver",
      urgency: "high",
    }),
  },
  {
    label: "Ignore docs comments",
    description: "Skip issue comments labeled docs.",
    create: () => ({
      ...blankRule(),
      name: "Ignore docs comments",
      conditions: { ...blankConditions(), eventTypes: ["issue_commented"], label: "docs" },
    }),
  },
];

function blankConditions(): DraftConditions {
  return {
    eventTypes: [],
    repo: "",
    authorKind: "any",
    authorLogin: "",
    label: "",
    text: "",
  };
}

function blankRule(): Omit<DraftRule, "key"> {
  return {
    name: "",
    enabled: true,
    conditions: blankConditions(),
    actionType: "skip",
    urgency: "medium",
  };
}

function newKey(): string {
  return crypto.randomUUID();
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function toDraft(rule: SavedRule): DraftRule {
  return {
    key: rule.id,
    id: rule.id,
    name: rule.name,
    enabled: rule.enabled,
    conditions: {
      eventTypes: rule.conditions.eventTypes,
      repo: rule.conditions.repo ?? "",
      authorKind: rule.conditions.author.kind,
      authorLogin: rule.conditions.author.kind === "login" ? rule.conditions.author.login : "",
      label: rule.conditions.label ?? "",
      text: rule.conditions.text ?? "",
    },
    actionType: rule.action.type,
    urgency: rule.action.type === "deliver" ? rule.action.urgency : "medium",
  };
}

function toInput(rule: DraftRule): RuleInput {
  return {
    name: rule.name,
    enabled: rule.enabled,
    conditions: {
      eventTypes: rule.conditions.eventTypes,
      repo: blankToNull(rule.conditions.repo),
      author:
        rule.conditions.authorKind === "login"
          ? { kind: "login", login: rule.conditions.authorLogin }
          : { kind: rule.conditions.authorKind },
      label: blankToNull(rule.conditions.label),
      text: blankToNull(rule.conditions.text),
    },
    action:
      rule.actionType === "deliver"
        ? { type: "deliver", urgency: rule.urgency }
        : { type: "skip" },
  };
}

export function RulesPage() {
  const project = useCurrentProject();
  const rulesQuery = useRules(project.id);
  const [rulesRevision, setRulesRevision] = useState(0);

  return (
    <>
      <title>{`${project.name} rules · Bother Me Not`}</title>

      <Panel
        eyebrow="Decision order"
        title="Rules decide first. Unmatched events go to the AI."
        description="Each event walks this order once, and the first match wins."
      >
        <ol className={styles.flow}>
          <li className={styles.flowStep}>
            <span className={styles.flowIndex}>01</span>
            <div>
              <span className={styles.flowKind}>Built in · Always on</span>
              <h3 className={styles.flowTitle}>Skip passing CI</h3>
              <p className={styles.flowText}>
                Passing check runs are saved as skipped and never reach the model.
              </p>
            </div>
          </li>
          <li className={styles.flowStep}>
            <span className={styles.flowIndex}>02</span>
            <div>
              <span className={styles.flowKind}>Your rules · Top to bottom</span>
              <h3 className={styles.flowTitle}>First match wins</h3>
              <p className={styles.flowText}>
                Skip an event or deliver it at a fixed urgency. Paused rules are ignored.
              </p>
            </div>
          </li>
          <li className={styles.flowStep}>
            <span className={styles.flowIndex}>03</span>
            <div>
              <span className={styles.flowKind}>Fallback · Uses your model</span>
              <h3 className={styles.flowTitle}>AI evaluation</h3>
              <p className={styles.flowText}>
                Anything unmatched is judged by the AI using this project&apos;s context.
              </p>
            </div>
          </li>
        </ol>
        <p className={styles.flowFoot}>
          Changes apply to future events. Decisions already recorded in Alerts stay unchanged.
        </p>
      </Panel>

      <Panel
        eyebrow="Your rules"
        title="Custom rules"
        description="These run after the built-in skip and before the AI. Order matters: the first matching rule wins."
      >
        {rulesQuery.isPending ? (
          <Skeleton label="Rules loading" />
        ) : rulesQuery.isError ? (
          <div className={styles.errorState}>
            <Notice tone="error">{describeError(rulesQuery.error)}</Notice>
            <div>
              <Button
                variant="secondary"
                onClick={() => void rulesQuery.refetch()}
                pending={rulesQuery.isFetching}
                pendingLabel="Trying again"
              >
                Try again
              </Button>
            </div>
          </div>
        ) : (
          <RulesEditor
            projectId={project.id}
            savedRules={rulesQuery.data.rules}
            onSaved={() => setRulesRevision((revision) => revision + 1)}
          />
        )}
      </Panel>

      <RulesPreviewPanel key={rulesRevision} projectId={project.id} />
    </>
  );
}

function RulesEditor({
  projectId,
  savedRules,
  onSaved,
}: {
  projectId: string;
  savedRules: SavedRule[];
  onSaved: () => void;
}) {
  const save = useSaveRules(projectId);
  const [draft, setDraft] = useState<DraftRule[]>(() => savedRules.map(toDraft));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const edited = (next: DraftRule[]) => {
    setDraft(next);
    setDirty(true);
    setSaved(false);
    setFormError(null);
  };

  const clearRuleError = (key: string) =>
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });

  const updateRule = (key: string, updater: (rule: DraftRule) => DraftRule) => {
    clearRuleError(key);
    edited(draft.map((rule) => (rule.key === key ? updater(rule) : rule)));
  };

  const moveRule = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.length) return;
    const next = [...draft];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    edited(next);
  };

  const removeRule = (key: string) => {
    clearRuleError(key);
    edited(draft.filter((rule) => rule.key !== key));
  };

  const addDraft = (rule: Omit<DraftRule, "key">) => {
    if (draft.length >= 20) return;
    edited([...draft, { ...rule, key: newKey() }]);
  };

  const discard = () => {
    setDraft(savedRules.map(toDraft));
    setErrors({});
    setDirty(false);
    setSaved(false);
    setFormError(null);
    save.reset();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    setFormError(null);

    const nextErrors: Record<string, string> = {};
    const inputs: SaveRulesBody["rules"] = [];
    for (const rule of draft) {
      const checked = validate(ruleInputSchema, toInput(rule));
      if ("errors" in checked) {
        nextErrors[rule.key] = Object.values(checked.errors)[0] ?? "Check this rule.";
        continue;
      }
      inputs.push(rule.id ? { ...checked.data, id: rule.id } : checked.data);
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const submitted = draft;
    save.mutate(
      { rules: inputs },
      {
        onSuccess: (data) => {
          setDraft(data.rules.map(toDraft));
          setDirty(false);
          setSaved(true);
          setErrors({});
          setFormError(null);
          onSaved();
        },
        onError: (err) => {
          const fields = serverFieldErrors(err);
          const mapped: Record<string, string> = {};
          let hasUnmapped = false;
          for (const [path, message] of Object.entries(fields)) {
            const match = /^rules\.(\d+)(?:\.|$)/.exec(path);
            const key = match ? submitted[Number(match[1])]?.key : undefined;
            if (key) mapped[key] ??= message;
            else hasUnmapped = true;
          }
          if (Object.keys(mapped).length > 0) setErrors(mapped);
          if (Object.keys(mapped).length > 0) {
            setFormError(
              hasUnmapped || Object.keys(fields).length > Object.keys(mapped).length
                ? "Some fields need attention before the rules can be saved."
                : "Check the highlighted rules and try again.",
            );
          } else {
            setFormError(
              Object.keys(fields).length > 0
                ? "The server rejected these rules. Check the fields and try again."
                : describeError(err),
            );
          }
        },
      },
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate className={styles.editor}>
      <div className={styles.templates}>
        <h3 className={styles.blockTitle}>Start from a template</h3>
        <div className={styles.templateGrid}>
          {TEMPLATES.map((template) => (
            <button
              key={template.label}
              type="button"
              className={styles.template}
              disabled={draft.length >= 20 || save.isPending}
              onClick={() => addDraft(template.create())}
            >
              <strong>{template.label}</strong>
              <span>{template.description}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={styles.editorTop}>
        <p className={styles.count}>
          {draft.length === 0
            ? "No custom rules yet."
            : `${draft.length} custom ${draft.length === 1 ? "rule" : "rules"} · checked from top to bottom`}
        </p>
        <Button
          variant="secondary"
          type="button"
          disabled={draft.length >= 20 || save.isPending}
          onClick={() => addDraft(blankRule())}
        >
          <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
          Add rule
        </Button>
      </div>

      {saved && (
        <Notice tone="success" onDismiss={() => setSaved(false)}>
          Rules saved. They apply to the next event that arrives.
        </Notice>
      )}
      {formError && <Notice tone="error">{formError}</Notice>}

      {draft.length === 0 ? (
        <p className={styles.empty}>
          Choose a template or add a blank rule. Until then, everything not skipped by the built-in
          rule goes to the AI.
        </p>
      ) : (
        <ol className={styles.ruleList}>
          {draft.map((rule, index) => (
            <li key={rule.key}>
              <RuleCard
                rule={rule}
                index={index}
                total={draft.length}
                error={errors[rule.key]}
                onChange={(next) => updateRule(rule.key, () => next)}
                onMove={(direction) => moveRule(index, direction)}
                onRemove={() => removeRule(rule.key)}
              />
            </li>
          ))}
        </ol>
      )}

      <div className={styles.actions}>
        <span className={styles.dirtyNote} aria-live="polite">
          {dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <div className={styles.actionButtons}>
          <Button
            variant="secondary"
            type="button"
            disabled={!dirty || save.isPending}
            onClick={discard}
          >
            <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
            Discard
          </Button>
          <Button
            type="submit"
            disabled={!dirty && !save.isPending}
            pending={save.isPending}
            pendingLabel="Saving rules"
          >
            <Save size={14} strokeWidth={1.75} aria-hidden="true" />
            Save rules
          </Button>
        </div>
      </div>
    </form>
  );
}

function RuleCard({
  rule,
  index,
  total,
  error,
  onChange,
  onMove,
  onRemove,
}: {
  rule: DraftRule;
  index: number;
  total: number;
  error?: string;
  onChange: (rule: DraftRule) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const patchConditions = (patch: Partial<DraftConditions>) => {
    onChange({ ...rule, conditions: { ...rule.conditions, ...patch } });
  };

  const toggleEvent = (type: DraftEventType) => {
    const eventTypes = rule.conditions.eventTypes.includes(type)
      ? rule.conditions.eventTypes.filter((value) => value !== type)
      : [...rule.conditions.eventTypes, type];
    patchConditions({ eventTypes });
  };

  const errorId = `rule-error-${rule.key}`;

  return (
    <article className={rule.enabled ? styles.card : `${styles.card} ${styles.cardPaused}`}>
      <div className={styles.cardTop}>
        <span className={styles.position}>{String(index + 1).padStart(2, "0")}</span>
        <div className={styles.nameField}>
          <input
            className={`${controlClass} ${styles.nameInput}`}
            value={rule.name}
            onChange={(event) => onChange({ ...rule, name: event.target.value })}
            placeholder="Rule name"
            aria-label="Rule name"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            maxLength={80}
            autoComplete="off"
          />
        </div>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            className={styles.toggleInput}
            checked={rule.enabled}
            onChange={(event) => onChange({ ...rule, enabled: event.target.checked })}
            aria-label={`Enable rule "${rule.name.trim() || "untitled rule"}"`}
          />
          <span className={styles.toggleTrack} aria-hidden="true">
            <span className={styles.toggleThumb} />
          </span>
          <span className={styles.toggleText} aria-hidden="true">
            {rule.enabled ? "On" : "Off"}
          </span>
        </label>
        <div className={styles.cardTools}>
          <button
            type="button"
            className={styles.iconButton}
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Move rule ${index + 1} up`}
            title="Move up"
          >
            <ArrowUp size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            aria-label={`Move rule ${index + 1} down`}
            title="Move down"
          >
            <ArrowDown size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${styles.iconButton} ${styles.removeButton}`}
            onClick={onRemove}
            aria-label={`Remove rule ${index + 1}`}
            title="Remove rule"
          >
            <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={styles.cardBody}>
        <fieldset className={styles.fieldset}>
          <legend className={styles.fieldLabel}>Event type</legend>
          <div className={styles.chips}>
            {EVENT_OPTIONS.map((option) => {
              const active = rule.conditions.eventTypes.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  className={active ? `${styles.chip} ${styles.chipActive}` : styles.chip}
                  onClick={() => toggleEvent(option.value)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <p className={styles.fieldHint}>
            Leave empty to match any event. Passing CI is already handled above.
          </p>
        </fieldset>

        <div className={styles.conditionGrid}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Repository</span>
            <input
              className={controlClass}
              value={rule.conditions.repo}
              onChange={(event) => patchConditions({ repo: event.target.value })}
              placeholder="owner/repo"
              maxLength={200}
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>Author</span>
            <select
              className={controlClass}
              value={rule.conditions.authorKind}
              onChange={(event) =>
                patchConditions({ authorKind: event.target.value as DraftAuthorKind })
              }
            >
              <option value="any">Anyone</option>
              <option value="bot">A bot account</option>
              <option value="login">A specific login</option>
            </select>
          </label>

          {rule.conditions.authorKind === "login" && (
            <label className={styles.field}>
              <span className={styles.fieldLabel}>GitHub login</span>
              <input
                className={controlClass}
                value={rule.conditions.authorLogin}
                onChange={(event) => patchConditions({ authorLogin: event.target.value })}
                placeholder="dependabot[bot]"
                maxLength={40}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
          )}

          <label className={styles.field}>
            <span className={styles.fieldLabel}>Has label</span>
            <input
              className={controlClass}
              value={rule.conditions.label}
              onChange={(event) => patchConditions({ label: event.target.value })}
              placeholder="security"
              maxLength={50}
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>Contains text</span>
            <input
              className={controlClass}
              value={rule.conditions.text}
              onChange={(event) => patchConditions({ text: event.target.value })}
              placeholder="title or description"
              maxLength={100}
              autoComplete="off"
            />
          </label>
        </div>

        <div className={styles.actionBuilder}>
          <span className={styles.thenLabel}>Then</span>
          <div className={styles.actionField}>
            <select
              className={controlClass}
              value={rule.actionType}
              onChange={(event) =>
                onChange({ ...rule, actionType: event.target.value as "skip" | "deliver" })
              }
              aria-label="Rule action"
            >
              <option value="skip">Skip this event</option>
              <option value="deliver">Deliver an alert</option>
            </select>
          </div>
          {rule.actionType === "deliver" && (
            <>
              <span className={styles.asLabel}>as</span>
              <div className={styles.urgencyField}>
                <select
                  className={controlClass}
                  value={rule.urgency}
                  onChange={(event) =>
                    onChange({ ...rule, urgency: event.target.value as RuleUrgency })
                  }
                  aria-label="Delivery urgency"
                >
                  <option value="high">High urgency</option>
                  <option value="medium">Medium urgency</option>
                  <option value="low">Low urgency</option>
                </select>
              </div>
            </>
          )}
        </div>

        {error && (
          <p id={errorId} className={styles.ruleError} role="alert">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}

function RulesPreviewPanel({ projectId }: { projectId: string }) {
  const alerts = useAlerts(projectId, "all");
  const preview = usePreviewRules(projectId);
  const items = alerts.data?.pages.flatMap((page) => page.signals) ?? [];
  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    if (items.length === 0) {
      setSelectedId("");
      return;
    }
    if (!items.some((alert) => alert.id === selectedId)) {
      setSelectedId(items[0]?.id ?? "");
    }
  }, [items, selectedId]);

  const runPreview = () => {
    if (!selectedId) return;
    preview.mutate({ signalId: selectedId });
  };

  return (
    <Panel
      eyebrow="Dry run"
      title="Try a recent event"
      description="Checks the saved rule order without sending a message or changing the event."
    >
      {alerts.isPending ? (
        <Skeleton label="Recent events loading" />
      ) : alerts.isError ? (
        <Notice tone="error">{describeError(alerts.error)}</Notice>
      ) : items.length === 0 ? (
        <p className={styles.previewEmpty}>
          No events have arrived yet. Once GitHub sends one, you can test how the rules handle it.
        </p>
      ) : (
        <div className={styles.preview}>
          <div className={styles.previewControls}>
            <label className={styles.previewSelect}>
              <span className={styles.fieldLabel}>Recent event</span>
              <select
                className={controlClass}
                value={selectedId}
                onChange={(event) => {
                  setSelectedId(event.target.value);
                  preview.reset();
                }}
              >
                {items.map((alert) => (
                  <option key={alert.id} value={alert.id}>
                    {alert.title ?? "Untitled event"} · {alert.repo ?? "unknown repository"}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="secondary"
              type="button"
              onClick={runPreview}
              disabled={!selectedId}
              pending={preview.isPending}
              pendingLabel="Testing"
            >
              <Play size={14} strokeWidth={1.75} aria-hidden="true" />
              Test saved rules
            </Button>
          </div>

          {preview.isError && <Notice tone="error">{describeError(preview.error)}</Notice>}
          {preview.data && <PreviewOutcome preview={preview.data} />}
        </div>
      )}
    </Panel>
  );
}

function PreviewOutcome({ preview }: { preview: RulesPreview }) {
  const { signal, decision } = preview;
  const meta = [signal.repo, signal.author].filter(Boolean).join(" · ");

  return (
    <div className={styles.outcome} role="status">
      <div className={styles.outcomeSignal}>
        <span className={styles.outcomeType}>{TYPE_LABEL[signal.type] ?? signal.type}</span>
        <span className={styles.outcomeTitle}>{signal.title ?? "Untitled event"}</span>
        {meta && <span className={styles.outcomeMeta}>{meta}</span>}
        {signal.labels.length > 0 && (
          <div className={styles.outcomeLabels}>
            {signal.labels.slice(0, 6).map((label) => (
              <span key={label} className={styles.outcomeLabel}>
                {label}
              </span>
            ))}
          </div>
        )}
      </div>

      {!decision ? (
        <div className={`${styles.outcomeDecision} ${styles.outcomeAi}`}>
          <span className={styles.outcomeBadge}>No rule matched</span>
          <p className={styles.outcomeText}>This event would go to the AI for a decision.</p>
        </div>
      ) : (
        <div
          className={`${styles.outcomeDecision} ${
            decision.deliver ? styles.outcomeDeliver : styles.outcomeSkip
          }`}
        >
          <div className={styles.outcomeHead}>
            <span className={styles.outcomeBadge}>{decision.deliver ? "Deliver" : "Skip"}</span>
            {decision.deliver && (
              <span className={styles.outcomeUrgency}>{URGENCY_LABEL[decision.urgency]} urgency</span>
            )}
            <span className={styles.outcomeRule}>
              {decision.rule?.id === null ? "Built-in rule" : "Matched rule"}:{" "}
              <strong>{decision.rule?.name ?? "Rules"}</strong>
            </span>
          </div>
          <p className={styles.outcomeText}>{decision.reason}</p>
          <p className={styles.outcomeSummary}>{decision.summary}</p>
        </div>
      )}
    </div>
  );
}
