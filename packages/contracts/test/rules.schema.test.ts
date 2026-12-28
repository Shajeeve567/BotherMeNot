import { describe, expect, it } from "vitest";
import {
  describeRuleConditions,
  evaluateRules,
  parseStoredRule,
  ruleAuthorSchema,
  ruleConditionsSchema,
  saveRulesBodySchema,
  type EvaluableRule,
  type StoredRuleShape,
} from "../src/rules.schema.js";

const RULE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_RULE_ID = "22222222-2222-4222-8222-222222222222";

function payload(overrides: Record<string, unknown> = {}) {
  return {
    repo: "acme/web",
    title: "Fix the login flow",
    body: "Steps to reproduce inside.",
    author: "alice",
    url: "https://github.com/acme/web/issues/1",
    labels: ["bug", "security"],
    ...overrides,
  };
}

function signal(type = "issue_created", payloadOverrides: Record<string, unknown> = {}) {
  return { type, payload: payload(payloadOverrides) };
}

function conditions(input: Record<string, unknown>) {
  return ruleConditionsSchema.parse(input);
}

function rule(overrides: Partial<EvaluableRule> = {}): EvaluableRule {
  return {
    id: RULE_ID,
    name: "Test rule",
    enabled: true,
    conditions: conditions({ eventTypes: ["issue_created"] }),
    action: { type: "skip" },
    ...overrides,
  };
}

describe("ruleAuthorSchema", () => {
  it("strips whitespace and a leading @ from a login", () => {
    expect(ruleAuthorSchema.parse({ kind: "login", login: "  @OctoCat  " })).toEqual({
      kind: "login",
      login: "OctoCat",
    });
  });

  it("rejects a bare @ and blank logins", () => {
    expect(() => ruleAuthorSchema.parse({ kind: "login", login: "@" })).toThrow(
      "Enter a GitHub login or choose another author option.",
    );
    expect(() => ruleAuthorSchema.parse({ kind: "login", login: "   " })).toThrow(
      "Enter a GitHub login or choose another author option.",
    );
  });

  it("limits a login to 39 characters", () => {
    expect(() => ruleAuthorSchema.parse({ kind: "login", login: "a".repeat(40) })).toThrow(
      "GitHub logins are at most 39 characters.",
    );
  });
});

describe("ruleConditionsSchema", () => {
  it("fills defaults for omitted optional fields", () => {
    expect(ruleConditionsSchema.parse({ eventTypes: ["pr_opened"] })).toEqual({
      eventTypes: ["pr_opened"],
      repo: null,
      author: { kind: "any" },
      label: null,
      text: null,
    });
  });

  it("requires at least one real condition", () => {
    const empty = { eventTypes: [], author: { kind: "any" }, repo: null, label: null, text: null };
    expect(() => ruleConditionsSchema.parse(empty)).toThrow("Add at least one condition.");
  });

  it("trims configured text values", () => {
    expect(
      ruleConditionsSchema.parse({ eventTypes: [], repo: "  acme/web  ", label: null, text: "  login  " }),
    ).toMatchObject({ repo: "acme/web", label: null, text: "login" });
  });
});

describe("saveRulesBodySchema", () => {
  const validRule = { name: "Rule", conditions: { eventTypes: ["issue_created"] }, action: { type: "skip" as const } };

  it("accepts up to 20 rules", () => {
    expect(saveRulesBodySchema.parse({ rules: Array.from({ length: 20 }, () => validRule) }).rules).toHaveLength(20);
  });

  it("rejects more than 20 rules", () => {
    expect(() =>
      saveRulesBodySchema.parse({ rules: Array.from({ length: 21 }, () => validRule) }),
    ).toThrow("A project can have up to 20 rules.");
  });

  it("rejects duplicate saved rule ids", () => {
    const rules = [
      { ...validRule, id: RULE_ID },
      { ...validRule, id: RULE_ID },
    ];
    expect(() => saveRulesBodySchema.parse({ rules })).toThrow("Each saved rule can appear only once.");
  });

  it("rejects non-uuid saved rule ids", () => {
    expect(() => saveRulesBodySchema.parse({ rules: [{ ...validRule, id: "not-a-uuid" }] })).toThrow();
  });
});

describe("parseStoredRule", () => {
  const row: StoredRuleShape = {
    id: RULE_ID,
    name: "Security",
    enabled: true,
    conditions: { eventTypes: ["issue_created"], repo: null, author: { kind: "any" }, label: "security", text: null },
    action: "deliver",
    urgency: "high",
  };

  it("builds a deliver action with its urgency", () => {
    expect(parseStoredRule(row)).toMatchObject({
      id: RULE_ID,
      name: "Security",
      action: { type: "deliver", urgency: "high" },
    });
  });

  it("builds a skip action without an urgency", () => {
    expect(parseStoredRule({ ...row, action: "skip", urgency: null }).action).toEqual({ type: "skip" });
  });

  it("rejects inconsistent action and urgency values", () => {
    expect(() => parseStoredRule({ ...row, urgency: null })).toThrow();
    expect(() => parseStoredRule({ ...row, action: "skip", urgency: "high" })).toThrow();
  });
});

describe("describeRuleConditions", () => {
  it("renders every configured condition in plain language", () => {
    const parsed = conditions({
      eventTypes: ["ci_run_failed", "pr_opened"],
      repo: "acme/web",
      author: { kind: "login", login: "@alice" },
      label: "bug",
      text: "login",
    });
    expect(describeRuleConditions(parsed)).toBe(
      'the event is failed CI or a pull request opened and the repository is acme/web and the author is alice and it has the label "bug" and its text contains "login"',
    );
  });

  it("renders the bot author option", () => {
    expect(describeRuleConditions(conditions({ author: { kind: "bot" } }))).toBe("the author is a bot");
  });
});

describe("evaluateRules", () => {
  it("always skips passing CI with the built-in rule before looking at custom rules", () => {
    const custom = rule({
      name: "Try to deliver CI",
      conditions: conditions({ eventTypes: ["ci_run_succeeded"] }),
      action: { type: "deliver", urgency: "high" },
    });

    expect(evaluateRules(signal("ci_run_succeeded"), [custom])).toEqual({
      deliver: false,
      urgency: "low",
      reason: "Passing CI runs don't need attention.",
      summary: "CI passed. No alert needed.",
      score: 0,
      evaluator: "rules",
      rule: { id: null, name: "Skip passing CI" },
    });
  });

  it("matches every configured condition, case-insensitively where appropriate", () => {
    const security = rule({
      name: "Security issues",
      conditions: conditions({
        eventTypes: ["issue_created", "pr_opened"],
        repo: "Acme/Web",
        author: { kind: "login", login: "@ALICE" },
        label: "Security",
        text: "LOGIN",
      }),
      action: { type: "deliver", urgency: "high" },
    });

    const result = evaluateRules(
      signal("issue_created", {
        repo: "acme/web",
        title: "Fix the login flow",
        author: "  alice  ",
        labels: ["bug", "security"],
      }),
      [security],
    );

    expect(result).toEqual({
      deliver: true,
      urgency: "high",
      reason:
        'Matched because the event is an issue opened or a pull request opened and the repository is Acme/Web and the author is ALICE and it has the label "Security" and its text contains "LOGIN".',
      summary: 'Rule "Security issues" flagged this as high urgency.',
      score: 85,
      evaluator: "rules",
      rule: { id: RULE_ID, name: "Security issues" },
    });
  });

  it("matches text in the body as well as the title", () => {
    const textRule = rule({ conditions: conditions({ text: "reproduce" }) });
    expect(evaluateRules(signal("issue_created", { title: "Something else" }), [textRule])).toMatchObject({
      deliver: false,
      rule: { id: RULE_ID },
    });
  });

  it("matches bots by their [bot] suffix", () => {
    const botRule = rule({ conditions: conditions({ author: { kind: "bot" } }) });
    expect(evaluateRules(signal("pr_opened", { author: "dependabot[bot]" }), [botRule])).not.toBeNull();
    expect(evaluateRules(signal("pr_opened", { author: "  Renovate[BOT]  " }), [botRule])).not.toBeNull();
    expect(evaluateRules(signal("pr_opened", { author: "dependabot" }), [botRule])).toBeNull();
  });

  it("does not match a specific login as a substring or alias", () => {
    const alice = rule({ conditions: conditions({ author: { kind: "login", login: "alice" } }) });
    expect(evaluateRules(signal("issue_created", { author: "alice" }), [alice])).not.toBeNull();
    expect(evaluateRules(signal("issue_created", { author: "alice-bot" }), [alice])).toBeNull();
    expect(evaluateRules(signal("issue_created", { author: "@alice" }), [alice])).toBeNull();
  });

  it.each([
    ["event type", { eventTypes: ["pr_opened"] }, "issue_created", {}],
    ["repository", { repo: "acme/other" }, "issue_created", {}],
    ["author", { author: { kind: "login", login: "bob" } }, "issue_created", {}],
    ["label", { label: "docs" }, "issue_created", {}],
    ["text", { text: "missing phrase" }, "issue_created", {}],
  ])("does not match when the %s condition fails", (_label, conditionOverrides, type, payloadOverrides) => {
    const candidate = rule({ conditions: conditions(conditionOverrides) });
    expect(evaluateRules(signal(type, payloadOverrides), [candidate])).toBeNull();
  });

  it("treats an empty eventTypes list as unrestricted", () => {
    const anyEvent = rule({ conditions: conditions({ repo: "acme/web" }) });
    expect(evaluateRules(signal("pr_synchronized"), [anyEvent])).not.toBeNull();
  });

  it("uses the first enabled matching rule and skips disabled ones", () => {
    const text = { text: "login" };
    const rules = [
      rule({ name: "Disabled", enabled: false, conditions: conditions(text), action: { type: "deliver", urgency: "high" } }),
      rule({ name: "First", conditions: conditions(text), action: { type: "deliver", urgency: "medium" } }),
      rule({ name: "Second", conditions: conditions(text), action: { type: "skip" } }),
    ];

    expect(evaluateRules(signal(), rules)).toMatchObject({
      deliver: true,
      urgency: "medium",
      score: 55,
      rule: { id: RULE_ID, name: "First" },
    });
  });

  it("uses the generic rule id when another rule wins", () => {
    const text = { text: "login" };
    const rules = [
      rule({ name: "First", conditions: conditions(text), action: { type: "deliver", urgency: "low" } }),
      rule({ id: OTHER_RULE_ID, name: "Second", conditions: conditions(text), action: { type: "skip" } }),
    ];

    expect(evaluateRules(signal(), rules)).toMatchObject({
      urgency: "low",
      score: 25,
      rule: { id: RULE_ID, name: "First" },
    });
  });

  it("maps deliver urgency to the documented score bands", () => {
    const scores = (
      [
        ["low", 25],
        ["medium", 55],
        ["high", 85],
      ] as const
    ).map(([urgency, score]) => {
      const result = evaluateRules(signal(), [
        rule({
          conditions: conditions({ text: "login" }),
          action: { type: "deliver", urgency },
        }),
      ]);
      return [urgency, result?.score];
    });

    expect(scores).toEqual([
      ["low", 25],
      ["medium", 55],
      ["high", 85],
    ]);
  });

  it("builds a skip decision for a matching skip rule", () => {
    const skip = rule({ name: "Skip bot work", conditions: conditions({ text: "login" }) });
    expect(evaluateRules(signal(), [skip])).toEqual({
      deliver: false,
      urgency: "low",
      reason: 'Matched because its text contains "login".',
      summary: 'Skipped by rule "Skip bot work".',
      score: 0,
      evaluator: "rules",
      rule: { id: RULE_ID, name: "Skip bot work" },
    });
  });

  it("returns null when no rule matches or there are no rules", () => {
    const unmatched = rule({ conditions: conditions({ text: "not in this event" }) });
    expect(evaluateRules(signal(), [unmatched])).toBeNull();
    expect(evaluateRules(signal(), [])).toBeNull();
  });

  it("returns null for an unknown signal type or an invalid payload", () => {
    expect(evaluateRules({ type: "deployment_created", payload: payload() }, [rule()])).toBeNull();
    expect(
      evaluateRules({ type: "issue_created", payload: { repo: "acme/web" } }, [rule()]),
    ).toBeNull();
  });
});
