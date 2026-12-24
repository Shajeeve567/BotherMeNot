import { z } from "zod";
import type { EvaluationResult } from "./evalution.schema.js";
import { signalPayloadSchema, signalTypeSchema } from "./signals.schema.js";

const nullableText = (max: number, minMessage: string, maxMessage: string) =>
  z.string().trim().min(1, minMessage).max(max, maxMessage).nullable().default(null);

export const ruleAuthorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("any") }),
  z.object({ kind: z.literal("bot") }),
  z.object({
    kind: z.literal("login"),
    login: z
      .string()
      .trim()
      .transform((login) => login.replace(/^@/, ""))
      .pipe(
        z
          .string()
          .min(1, "Enter a GitHub login or choose another author option.")
          .max(39, "GitHub logins are at most 39 characters."),
      ),
  }),
]);

export const ruleConditionsSchema = z
  .object({
    eventTypes: z
      .array(signalTypeSchema)
      .max(6, "Choose up to six event types.")
      .default([]),
    repo: nullableText(200, "Enter a repository or leave it blank.", "Repository names are at most 200 characters."),
    author: ruleAuthorSchema.default({ kind: "any" }),
    label: nullableText(50, "Enter a label or leave it blank.", "Labels are at most 50 characters."),
    text: nullableText(100, "Enter some text or leave it blank.", "Text to match is at most 100 characters."),
  })
  .superRefine((conditions, ctx) => {
    const hasCondition =
      conditions.eventTypes.length > 0 ||
      conditions.repo !== null ||
      conditions.author.kind !== "any" ||
      conditions.label !== null ||
      conditions.text !== null;
    if (!hasCondition) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["eventTypes"],
        message: "Add at least one condition.",
      });
    }
  });

export const ruleActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("skip") }),
  z.object({ type: z.literal("deliver"), urgency: z.enum(["low", "medium", "high"]) }),
]);

export const ruleInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give this rule a name.")
    .max(80, "Keep the rule name to 80 characters or fewer."),
  enabled: z.boolean().default(true),
  conditions: ruleConditionsSchema,
  action: ruleActionSchema,
});

export const savedRuleInputSchema = ruleInputSchema.extend({
  id: z.string().uuid().optional(),
});

export const saveRulesBodySchema = z
  .object({
    rules: z.array(savedRuleInputSchema).max(20, "A project can have up to 20 rules."),
  })
  .superRefine((body, ctx) => {
    const seen = new Set<string>();
    body.rules.forEach((rule, index) => {
      if (!rule.id) return;
      if (seen.has(rule.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rules", index, "id"],
          message: "Each saved rule can appear only once.",
        });
      }
      seen.add(rule.id);
    });
  });

export const previewRulesBodySchema = z.object({
  signalId: z.string().uuid("Choose an event to test."),
});

export type RuleAuthor = z.infer<typeof ruleAuthorSchema>;
export type RuleConditions = z.infer<typeof ruleConditionsSchema>;
export type RuleAction = z.infer<typeof ruleActionSchema>;
export type RuleInput = z.infer<typeof ruleInputSchema>;
export type SavedRuleInput = z.infer<typeof savedRuleInputSchema>;
export type SaveRulesBody = z.infer<typeof saveRulesBodySchema>;
export type PreviewRulesBody = z.infer<typeof previewRulesBodySchema>;
export type RuleUrgency = Extract<RuleAction, { type: "deliver" }>["urgency"];

export interface EvaluableRule extends RuleInput {
  id: string | null;
}

export interface StoredRuleShape {
  id: string;
  name: string;
  enabled: boolean;
  conditions: unknown;
  action: "skip" | "deliver";
  urgency: "low" | "medium" | "high" | null;
}

const storedRuleSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    enabled: z.boolean(),
    conditions: ruleConditionsSchema,
    action: z.enum(["skip", "deliver"]),
    urgency: z.enum(["low", "medium", "high"]).nullable(),
  })
  .superRefine((rule, ctx) => {
    if (rule.action === "deliver" && rule.urgency === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["urgency"], message: "A deliver rule needs an urgency." });
    }
    if (rule.action === "skip" && rule.urgency !== null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["urgency"], message: "A skip rule cannot set an urgency." });
    }
  });

export function parseStoredRule(row: StoredRuleShape): EvaluableRule {
  const rule = storedRuleSchema.parse(row);
  return {
    id: rule.id,
    name: rule.name,
    enabled: rule.enabled,
    conditions: rule.conditions,
    action:
      rule.action === "deliver" && rule.urgency !== null
        ? { type: "deliver", urgency: rule.urgency }
        : { type: "skip" },
  };
}

const BUILT_IN_RULE_NAME = "Skip passing CI";

const URGENCY_SCORE: Record<RuleUrgency, number> = {
  high: 85,
  medium: 55,
  low: 25,
};

const EVENT_LABEL: Record<z.infer<typeof signalTypeSchema>, string> = {
  issue_created: "an issue opened",
  issue_commented: "an issue comment",
  pr_opened: "a pull request opened",
  pr_synchronized: "a pull request updated",
  ci_run_failed: "failed CI",
  ci_run_succeeded: "passed CI",
};

export function describeRuleConditions(conditions: RuleConditions): string {
  const parts: string[] = [];
  if (conditions.eventTypes.length > 0) {
    parts.push(`the event is ${conditions.eventTypes.map((type) => EVENT_LABEL[type]).join(" or ")}`);
  }
  if (conditions.repo !== null) parts.push(`the repository is ${conditions.repo}`);
  if (conditions.author.kind === "bot") parts.push("the author is a bot");
  if (conditions.author.kind === "login") parts.push(`the author is ${conditions.author.login}`);
  if (conditions.label !== null) parts.push(`it has the label "${conditions.label}"`);
  if (conditions.text !== null) parts.push(`its text contains "${conditions.text}"`);
  return parts.join(" and ");
}

function builtInDecision(): EvaluationResult {
  return {
    deliver: false,
    urgency: "low",
    reason: "Passing CI runs don't need attention.",
    summary: "CI passed. No alert needed.",
    score: 0,
    evaluator: "rules",
    rule: { id: null, name: BUILT_IN_RULE_NAME },
  };
}

function customDecision(rule: EvaluableRule): EvaluationResult {
  const provenance = { id: rule.id, name: rule.name };
  const reason = `Matched because ${describeRuleConditions(rule.conditions)}.`;
  if (rule.action.type === "skip") {
    return {
      deliver: false,
      urgency: "low",
      reason,
      summary: `Skipped by rule "${rule.name}".`,
      score: 0,
      evaluator: "rules",
      rule: provenance,
    };
  }
  return {
    deliver: true,
    urgency: rule.action.urgency,
    reason,
    summary: `Rule "${rule.name}" flagged this as ${rule.action.urgency} urgency.`,
    score: URGENCY_SCORE[rule.action.urgency],
    evaluator: "rules",
    rule: provenance,
  };
}

function matchesRule(
  conditions: RuleConditions,
  signal: z.infer<typeof signalPayloadSchema> & { type: z.infer<typeof signalTypeSchema> },
): boolean {
  if (conditions.eventTypes.length > 0 && !conditions.eventTypes.includes(signal.type)) return false;
  if (conditions.repo !== null && conditions.repo.toLowerCase() !== signal.repo.toLowerCase()) return false;

  const author = signal.author.trim().toLowerCase();
  if (conditions.author.kind === "bot" && !author.endsWith("[bot]")) return false;
  if (conditions.author.kind === "login" && author !== conditions.author.login.toLowerCase()) return false;

  if (
    conditions.label !== null &&
    !signal.labels.some((label) => label.trim().toLowerCase() === conditions.label!.toLowerCase())
  ) {
    return false;
  }
  if (conditions.text !== null) {
    const haystack = `${signal.title}\n${signal.body ?? ""}`.toLowerCase();
    if (!haystack.includes(conditions.text.toLowerCase())) return false;
  }
  return true;
}

export function evaluateRules(
  signal: { type: string; payload: unknown },
  rules: EvaluableRule[],
): EvaluationResult | null {
  const type = signalTypeSchema.safeParse(signal.type);
  if (!type.success) return null;
  if (type.data === "ci_run_succeeded") return builtInDecision();

  const payload = signalPayloadSchema.safeParse(signal.payload);
  if (!payload.success) return null;

  const candidate = { type: type.data, ...payload.data };
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (!matchesRule(rule.conditions, candidate)) continue;
    return customDecision(rule);
  }
  return null;
}
