import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerErrorHandler } from "../src/plugins/error-handler.js";
import { registerRuleRoutes } from "../src/routes/projects/rules.routes.js";

const mocks = vi.hoisted(() => ({
  projectsRepo: { findById: vi.fn() },
  projectRulesRepo: { findByProjectId: vi.fn(), replaceForProject: vi.fn() },
  signalsRepo: { findById: vi.fn() },
}));

vi.mock("@bother-me-not/db", () => mocks);

const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_USER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const RULE_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_RULE_ID = "44444444-4444-4444-8444-444444444444";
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

function signalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SIGNAL_ID,
    projectId: PROJECT_ID,
    source: "github",
    externalId: "delivery-1",
    type: "issue_created",
    payload: {
      repo: "acme/web",
      title: "Security issue",
      body: "A vulnerability was reported.",
      author: "alice",
      url: "https://github.com/acme/web/issues/1",
      labels: ["security", "bug"],
    },
    rawPayload: {},
    status: "processed",
    receivedAt: NOW,
    formatted: null,
    error: null,
    ...overrides,
  };
}

let app: FastifyInstance;

beforeAll(async () => {
  app = Fastify({ logger: false });
  app.decorateRequest("user", null);
  app.decorate("authenticate", async (request: { user: { userId: string } }) => {
    request.user = { userId: OWNER_ID };
  });
  await registerErrorHandler(app);
  await registerRuleRoutes(app);
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  mocks.projectsRepo.findById.mockResolvedValue(projectRow());
});

describe("GET /api/projects/:id/rules", () => {
  it("returns stored rules in their saved order with parsed conditions and actions", async () => {
    mocks.projectRulesRepo.findByProjectId.mockResolvedValue([
      ruleRow(),
      ruleRow({
        id: OTHER_RULE_ID,
        name: "Skip docs",
        enabled: false,
        position: 1,
        conditions: {
          eventTypes: [],
          repo: null,
          author: { kind: "bot" },
          label: "docs",
          text: null,
        },
        action: "skip",
        urgency: null,
      }),
    ]);

    const response = await app.inject({ method: "GET", url: `/api/projects/${PROJECT_ID}/rules` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      rules: [
        {
          id: RULE_ID,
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
          action: { type: "deliver", urgency: "high" },
          createdAt: NOW.toISOString(),
          updatedAt: NOW.toISOString(),
        },
        {
          id: OTHER_RULE_ID,
          name: "Skip docs",
          enabled: false,
          position: 1,
          conditions: {
            eventTypes: [],
            repo: null,
            author: { kind: "bot" },
            label: "docs",
            text: null,
          },
          action: { type: "skip" },
          createdAt: NOW.toISOString(),
          updatedAt: NOW.toISOString(),
        },
      ],
    });
    expect(mocks.projectRulesRepo.findByProjectId).toHaveBeenCalledWith(PROJECT_ID);
  });

  it("returns an empty list when a project has no rules", async () => {
    mocks.projectRulesRepo.findByProjectId.mockResolvedValue([]);

    const response = await app.inject({ method: "GET", url: `/api/projects/${PROJECT_ID}/rules` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ rules: [] });
  });
});

describe("PUT /api/projects/:id/rules", () => {
  it("replaces all rules with ordered, normalized inputs and returns the saved rows", async () => {
    mocks.projectRulesRepo.replaceForProject.mockResolvedValue([ruleRow()]);

    const response = await app.inject({
      method: "PUT",
      url: `/api/projects/${PROJECT_ID}/rules`,
      payload: {
        rules: [
          {
            id: RULE_ID,
            name: "Security issues",
            enabled: true,
            conditions: { eventTypes: ["issue_created"], label: "security" },
            action: { type: "deliver", urgency: "high" },
          },
          {
            name: "Skip bots",
            enabled: false,
            conditions: { author: { kind: "bot" } },
            action: { type: "skip" },
          },
        ],
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      rules: [
        {
          id: RULE_ID,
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
          action: { type: "deliver", urgency: "high" },
          createdAt: NOW.toISOString(),
          updatedAt: NOW.toISOString(),
        },
      ],
    });
    expect(mocks.projectRulesRepo.replaceForProject).toHaveBeenCalledWith(PROJECT_ID, [
      {
        id: RULE_ID,
        name: "Security issues",
        enabled: true,
        conditions: {
          eventTypes: ["issue_created"],
          repo: null,
          author: { kind: "any" },
          label: "security",
          text: null,
        },
        action: "deliver",
        urgency: "high",
      },
      {
        id: undefined,
        name: "Skip bots",
        enabled: false,
        conditions: {
          eventTypes: [],
          repo: null,
          author: { kind: "bot" },
          label: null,
          text: null,
        },
        action: "skip",
        urgency: null,
      },
    ]);
  });

  it("returns 400 with validation details for a rule with no conditions", async () => {
    const response = await app.inject({
      method: "PUT",
      url: `/api/projects/${PROJECT_ID}/rules`,
      payload: {
        rules: [
          {
            name: "Empty rule",
            enabled: true,
            conditions: {},
            action: { type: "skip" },
          },
        ],
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: "Validation failed",
      issues: expect.arrayContaining([expect.objectContaining({ message: "Add at least one condition." })]),
    });
    expect(mocks.projectRulesRepo.replaceForProject).not.toHaveBeenCalled();
  });

  it("returns 400 for duplicate saved rule ids", async () => {
    const rule = {
      id: RULE_ID,
      name: "Duplicate",
      enabled: true,
      conditions: { eventTypes: ["issue_created"] },
      action: { type: "skip" },
    };
    const response = await app.inject({
      method: "PUT",
      url: `/api/projects/${PROJECT_ID}/rules`,
      payload: { rules: [rule, rule] },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: "Validation failed",
      issues: expect.arrayContaining([expect.objectContaining({ message: "Each saved rule can appear only once." })]),
    });
    expect(mocks.projectRulesRepo.replaceForProject).not.toHaveBeenCalled();
  });
});

describe("POST /api/projects/:id/rules/preview", () => {
  it("evaluates a project's signal through the saved rules and returns signal metadata", async () => {
    mocks.signalsRepo.findById.mockResolvedValue(signalRow());
    mocks.projectRulesRepo.findByProjectId.mockResolvedValue([ruleRow()]);

    const response = await app.inject({
      method: "POST",
      url: `/api/projects/${PROJECT_ID}/rules/preview`,
      payload: { signalId: SIGNAL_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      signal: {
        id: SIGNAL_ID,
        type: "issue_created",
        status: "processed",
        receivedAt: NOW.toISOString(),
        repo: "acme/web",
        title: "Security issue",
        author: "alice",
        labels: ["security", "bug"],
      },
      decision: {
        deliver: true,
        urgency: "high",
        reason:
          'Matched because the event is an issue opened and it has the label "security".',
        summary: 'Rule "Security issues" flagged this as high urgency.',
        score: 85,
        evaluator: "rules",
        rule: { id: RULE_ID, name: "Security issues" },
      },
    });
    expect(mocks.projectRulesRepo.findByProjectId).toHaveBeenCalledWith(PROJECT_ID);
    expect(mocks.projectRulesRepo.replaceForProject).not.toHaveBeenCalled();
  });

  it("returns a null decision when no rule matches", async () => {
    mocks.signalsRepo.findById.mockResolvedValue(signalRow({ type: "pr_opened" }));
    mocks.projectRulesRepo.findByProjectId.mockResolvedValue([ruleRow()]);

    const response = await app.inject({
      method: "POST",
      url: `/api/projects/${PROJECT_ID}/rules/preview`,
      payload: { signalId: SIGNAL_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().decision).toBeNull();
  });

  it("previews the built-in skip for passing CI", async () => {
    mocks.signalsRepo.findById.mockResolvedValue(
      signalRow({ type: "ci_run_succeeded", payload: { repo: "acme/web", title: "CI", body: null, author: "github-actions[bot]", url: "https://github.com/acme/web/actions/1", labels: [] } }),
    );
    mocks.projectRulesRepo.findByProjectId.mockResolvedValue([]);

    const response = await app.inject({
      method: "POST",
      url: `/api/projects/${PROJECT_ID}/rules/preview`,
      payload: { signalId: SIGNAL_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().decision).toMatchObject({
      deliver: false,
      evaluator: "rules",
      rule: { id: null, name: "Skip passing CI" },
    });
  });

  it("rejects a signal that is missing or belongs to another project", async () => {
    mocks.signalsRepo.findById.mockResolvedValueOnce(signalRow({ projectId: OTHER_PROJECT_ID }));
    mocks.signalsRepo.findById.mockResolvedValueOnce(undefined);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await app.inject({
        method: "POST",
        url: `/api/projects/${PROJECT_ID}/rules/preview`,
        payload: { signalId: SIGNAL_ID },
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "Event not found" });
    }
    expect(mocks.projectRulesRepo.findByProjectId).not.toHaveBeenCalled();
  });

  it("returns 400 for a malformed signal id", async () => {
    const response = await app.inject({
      method: "POST",
      url: `/api/projects/${PROJECT_ID}/rules/preview`,
      payload: { signalId: "not-a-uuid" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: "Validation failed" });
    expect(mocks.signalsRepo.findById).not.toHaveBeenCalled();
  });
});

describe("project ownership", () => {
  it.each([
    ["GET", "/api/projects/{id}/rules", undefined],
    [
      "PUT",
      "/api/projects/{id}/rules",
      { rules: [] },
    ],
    ["POST", "/api/projects/{id}/rules/preview", { signalId: SIGNAL_ID }],
  ])("returns 404 for %s %s when the project belongs to another user", async (method, path, payload) => {
    mocks.projectsRepo.findById.mockResolvedValue(projectRow({ userId: OTHER_USER_ID }));

    const response = await app.inject({
      method: method as "GET" | "PUT" | "POST",
      url: path.replace("{id}", PROJECT_ID),
      payload,
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "Not found" });
    expect(mocks.projectRulesRepo.findByProjectId).not.toHaveBeenCalled();
    expect(mocks.projectRulesRepo.replaceForProject).not.toHaveBeenCalled();
    expect(mocks.signalsRepo.findById).not.toHaveBeenCalled();
  });

  it("treats a malformed project id as not found without querying the database", async () => {
    const response = await app.inject({ method: "GET", url: "/api/projects/not-a-uuid/rules" });

    expect(response.statusCode).toBe(404);
    expect(mocks.projectsRepo.findById).not.toHaveBeenCalled();
  });
});
