import type { EvaluationResult as EvaluationResultType, ProcessSignalJobData } from "@bother-me-not/contracts";
import type { Job } from "bullmq";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signalsRepo: {
    findById: vi.fn(),
    updateStatus: vi.fn(),
    updateFormatted: vi.fn(),
    markFailed: vi.fn(),
  },
  projectsRepo: { findById: vi.fn() },
  projectContextRepo: { findByProjectId: vi.fn() },
  projectRulesRepo: { findByProjectId: vi.fn() },
  aiModelConfigsRepo: { findWithKeyByProjectId: vi.fn() },
  evaluateSignal: vi.fn(),
  updateLearnedContext: vi.fn(),
  queueDeliveries: vi.fn(),
}));

vi.mock("@bother-me-not/db", () => ({
  signalsRepo: mocks.signalsRepo,
  projectsRepo: mocks.projectsRepo,
  projectContextRepo: mocks.projectContextRepo,
  projectRulesRepo: mocks.projectRulesRepo,
  aiModelConfigsRepo: mocks.aiModelConfigsRepo,
}));
vi.mock("../src/signalAgent.js", () => ({ evaluateSignal: mocks.evaluateSignal }));
vi.mock("../src/learnContext.js", () => ({ updateLearnedContext: mocks.updateLearnedContext }));
vi.mock("../src/queueDeliveries.js", () => ({ queueDeliveries: mocks.queueDeliveries }));

import { handleSignal } from "../src/handle.js";

const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const RULE_ID = "33333333-3333-4333-8333-333333333333";
const SIGNAL_ID = "55555555-5555-4555-8555-555555555555";
const NOW = new Date("2026-12-28T10:00:00.000Z");

function projectRow(overrides: Record<string, unknown> = {}) {
  return {
    id: PROJECT_ID,
    userId: OWNER_ID,
    name: "Test project",
    aiContext: null,
    createdAt: NOW,
    ...overrides,
  };
}

function signalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SIGNAL_ID,
    projectId: PROJECT_ID,
    source: "github",
    externalId: "delivery-1",
    type: "issue_created",
    payload: {
      repo: "acme/web",
      title: "Fix the login flow",
      body: "Steps to reproduce inside.",
      author: "alice",
      url: "https://github.com/acme/web/issues/1",
      labels: ["bug", "security"],
    },
    rawPayload: {},
    status: "received",
    receivedAt: NOW,
    formatted: null,
    error: null,
    ...overrides,
  };
}

function ruleRow(overrides: Record<string, unknown> = {}) {
  return {
    id: RULE_ID,
    projectId: PROJECT_ID,
    name: "Security issues",
    enabled: true,
    position: 0,
    conditions: {
      eventTypes: ["issue_created"],
      repo: null,
      author: { kind: "any" },
      label: "security",
      text: null,
    },
    action: "deliver",
    urgency: "high",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

const aiDecision: EvaluationResultType = {
  deliver: true,
  urgency: "medium",
  reason: "A human should review this bug report soon.",
  summary: "New bug report on the login flow",
  score: 60,
  evaluator: "ai",
  model: "google/gemini-3.8-flash",
};

const job = { data: { signalId: SIGNAL_ID } } as Job<ProcessSignalJobData>;

beforeEach(() => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test-key");
  vi.spyOn(console, "log").mockImplementation(() => {});
  mocks.signalsRepo.findById.mockResolvedValue(signalRow());
  mocks.signalsRepo.updateStatus.mockResolvedValue(undefined);
  mocks.signalsRepo.updateFormatted.mockResolvedValue(undefined);
  mocks.signalsRepo.markFailed.mockResolvedValue(undefined);
  mocks.projectsRepo.findById.mockResolvedValue(projectRow());
  mocks.projectContextRepo.findByProjectId.mockResolvedValue(undefined);
  mocks.projectRulesRepo.findByProjectId.mockResolvedValue([]);
  mocks.evaluateSignal.mockResolvedValue(aiDecision);
  mocks.updateLearnedContext.mockResolvedValue(undefined);
  mocks.queueDeliveries.mockResolvedValue(1);
});

describe("handleSignal rule precedence", () => {
  it("uses a matching custom rule without calling the AI or updating learned context", async () => {
    mocks.projectRulesRepo.findByProjectId.mockResolvedValue([ruleRow()]);

    await handleSignal(job);

    expect(mocks.evaluateSignal).not.toHaveBeenCalled();
    expect(mocks.updateLearnedContext).not.toHaveBeenCalled();
    expect(mocks.signalsRepo.updateStatus.mock.calls.map((call) => call[1])).toEqual(["processing", "processed"]);
    expect(mocks.queueDeliveries).toHaveBeenCalledTimes(1);
    const [, decision] = mocks.queueDeliveries.mock.calls[0] as [unknown, EvaluationResultType];
    expect(decision).toMatchObject({
      deliver: true,
      urgency: "high",
      score: 85,
      evaluator: "rules",
      rule: { id: RULE_ID, name: "Security issues" },
    });
    expect(mocks.signalsRepo.updateFormatted).toHaveBeenCalledWith(SIGNAL_ID, decision);
  });

  it("uses the built-in passing-CI skip before custom rules and the AI", async () => {
    mocks.signalsRepo.findById.mockResolvedValue(signalRow({ type: "ci_run_succeeded" }));
    mocks.projectRulesRepo.findByProjectId.mockResolvedValue([
      ruleRow({
        name: "Deliver CI",
        conditions: {
          eventTypes: ["ci_run_succeeded"],
          repo: null,
          author: { kind: "any" },
          label: null,
          text: null,
        },
      }),
    ]);

    await handleSignal(job);

    expect(mocks.evaluateSignal).not.toHaveBeenCalled();
    expect(mocks.updateLearnedContext).not.toHaveBeenCalled();
    expect(mocks.queueDeliveries).toHaveBeenCalledWith(
      expect.objectContaining({ id: SIGNAL_ID }),
      expect.objectContaining({
        deliver: false,
        evaluator: "rules",
        rule: { id: null, name: "Skip passing CI" },
      }),
    );
  });

  it("reuses a decision already saved on the signal without re-running rules or AI", async () => {
    const savedDecision: EvaluationResultType = {
      deliver: true,
      urgency: "medium",
      reason: "Saved decision from an earlier attempt.",
      summary: "Saved alert",
      score: 55,
      evaluator: "rules",
      rule: { id: RULE_ID, name: "Saved rule" },
    };
    const savedSignal = signalRow({ status: "processing", formatted: savedDecision });
    mocks.signalsRepo.findById.mockResolvedValue(savedSignal);

    await handleSignal(job);

    expect(mocks.projectRulesRepo.findByProjectId).not.toHaveBeenCalled();
    expect(mocks.evaluateSignal).not.toHaveBeenCalled();
    expect(mocks.signalsRepo.updateFormatted).not.toHaveBeenCalled();
    expect(mocks.updateLearnedContext).not.toHaveBeenCalled();
    expect(mocks.queueDeliveries).toHaveBeenCalledWith(savedSignal, savedDecision);
    expect(mocks.signalsRepo.updateStatus).toHaveBeenLastCalledWith(SIGNAL_ID, "processed");
  });
});

describe("handleSignal AI fallback and context", () => {
  it("sends an unmatched signal to the AI and updates learned context after the decision", async () => {
    const existingNote = "The team cares most about security issues.";
    const unmatchedRule = ruleRow({
      conditions: {
        eventTypes: ["issue_created"],
        repo: null,
        author: { kind: "any" },
        label: "does-not-exist",
        text: null,
      },
    });
    mocks.projectRulesRepo.findByProjectId.mockResolvedValue([unmatchedRule]);
    mocks.projectContextRepo.findByProjectId.mockResolvedValue({
      id: "66666666-6666-4666-8666-666666666666",
      projectId: PROJECT_ID,
      context: existingNote,
      createdAt: NOW,
      updatedAt: NOW,
    });

    await handleSignal(job);

    expect(mocks.evaluateSignal).toHaveBeenCalledTimes(1);
    const [{ instructions, prompt, model }] = mocks.evaluateSignal.mock.calls[0] as [
      { instructions: string; prompt: string; model: { id: string; apiKey: string } },
    ];
    expect(instructions).toContain("Test project");
    expect(instructions).toContain(existingNote);
    expect(prompt).toContain("Fix the login flow");
    expect(model).toEqual({ id: "google/gemini-3.8-flash", apiKey: "test-key" });

    expect(mocks.signalsRepo.updateFormatted).toHaveBeenCalledWith(SIGNAL_ID, aiDecision);
    expect(mocks.queueDeliveries).toHaveBeenCalledWith(expect.objectContaining({ id: SIGNAL_ID }), aiDecision);
    expect(mocks.updateLearnedContext).toHaveBeenCalledWith({
      project: projectRow(),
      signal: signalRow(),
      decision: aiDecision,
      existing: existingNote,
    });
    expect(mocks.signalsRepo.updateStatus.mock.calls.map((call) => call[1])).toEqual(["processing", "processed"]);
  });

  it("does not fail or block the signal when the learned-context update fails", async () => {
    mocks.updateLearnedContext.mockRejectedValue(new Error("context agent unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(handleSignal(job)).resolves.toBeUndefined();

    expect(mocks.queueDeliveries).toHaveBeenCalledWith(expect.objectContaining({ id: SIGNAL_ID }), aiDecision);
    expect(mocks.signalsRepo.updateStatus).toHaveBeenLastCalledWith(SIGNAL_ID, "processed");
  });
});

describe("handleSignal guards", () => {
  it("returns without doing any work when the signal is already processed", async () => {
    mocks.signalsRepo.findById.mockResolvedValue(signalRow({ status: "processed" }));

    await handleSignal(job);

    expect(mocks.projectsRepo.findById).not.toHaveBeenCalled();
    expect(mocks.projectRulesRepo.findByProjectId).not.toHaveBeenCalled();
    expect(mocks.evaluateSignal).not.toHaveBeenCalled();
    expect(mocks.queueDeliveries).not.toHaveBeenCalled();
    expect(mocks.signalsRepo.updateStatus).not.toHaveBeenCalled();
  });

  it("rejects a missing signal as unrecoverable", async () => {
    mocks.signalsRepo.findById.mockResolvedValue(undefined);

    await expect(handleSignal(job)).rejects.toThrow(`Signal ${SIGNAL_ID} not found`);

    expect(mocks.projectsRepo.findById).not.toHaveBeenCalled();
    expect(mocks.evaluateSignal).not.toHaveBeenCalled();
  });
});
