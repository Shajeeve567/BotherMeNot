import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createTransport: vi.fn() }));

vi.mock("nodemailer", () => ({ createTransport: mocks.createTransport }));

import {
  EMAIL_NOT_CONFIGURED_REASON,
  getEmailConfig,
  type EmailSmtpConfig,
} from "../../src/email-config.js";
import {
  closeEmailTransporter,
  emailSender,
  renderEmailMessage,
  validateEmailTarget,
} from "../../src/senders/email.js";
import type { Alert } from "../../src/types.js";

const alert: Alert = {
  urgency: "high",
  summary: "Build failed on main",
  reason: "The deploy workflow exited with code 1.",
  eventType: "ci_run_succeeded",
  repo: "acme/web",
  title: "CI #12 failed",
  url: "https://github.com/acme/web/actions/runs/1",
};

const SMTP_ENV_KEYS = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_FROM",
] as const;

type Env = Record<string, string | undefined>;

const baseEnv: Env = {
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_USER: "mailer",
  SMTP_PASSWORD: "s3cret",
  SMTP_FROM: "alerts@example.test",
};

function setEmailEnv(overrides: Record<string, string> = {}): void {
  const values: Record<string, string> = { ...baseEnv, ...overrides } as Record<string, string>;
  for (const key of SMTP_ENV_KEYS) vi.stubEnv(key, values[key] ?? "");
}

function mockTransporter(sendMail = vi.fn().mockResolvedValue({ messageId: "msg-1" })) {
  const transporter = { sendMail, close: vi.fn() };
  mocks.createTransport.mockReturnValue(transporter);
  return transporter;
}

beforeEach(() => {
  closeEmailTransporter();
  mocks.createTransport.mockReset();
  setEmailEnv({
    SMTP_HOST: "",
    SMTP_PORT: "",
    SMTP_SECURE: "",
    SMTP_USER: "",
    SMTP_PASSWORD: "",
    SMTP_FROM: "",
  });
});

afterEach(() => {
  closeEmailTransporter();
  vi.unstubAllEnvs();
});

describe("getEmailConfig", () => {
  it("uses defaults with only SMTP_HOST and SMTP_FROM", () => {
    expect(
      getEmailConfig({ SMTP_HOST: " smtp.example.test ", SMTP_FROM: " alerts@example.test " }),
    ).toEqual({
      ok: true,
      config: {
        host: "smtp.example.test",
        port: 587,
        secure: false,
        auth: null,
        from: "alerts@example.test",
      },
    });
  });

  it("reads explicit port, secure mode, and credentials", () => {
    expect(
      getEmailConfig({
        SMTP_HOST: "smtp.example.test",
        SMTP_PORT: "465",
        SMTP_SECURE: "YES",
        SMTP_USER: " mailer ",
        SMTP_PASSWORD: " pass with spaces ",
        SMTP_FROM: "alerts@example.test",
      }),
    ).toEqual({
      ok: true,
      config: {
        host: "smtp.example.test",
        port: 465,
        secure: true,
        auth: { user: "mailer", pass: " pass with spaces " },
        from: "alerts@example.test",
      },
    });
  });

  it.each([
    ["missing host", { SMTP_HOST: "", SMTP_FROM: "alerts@example.test" }],
    ["missing from", { SMTP_HOST: "smtp.example.test", SMTP_FROM: "" }],
    ["invalid from", { SMTP_HOST: "smtp.example.test", SMTP_FROM: "not-an-email" }],
    ["host with a scheme", { SMTP_HOST: "smtp://smtp.example.test", SMTP_FROM: "alerts@example.test" }],
    ["host with whitespace", { SMTP_HOST: "smtp example.test", SMTP_FROM: "alerts@example.test" }],
    [
      "invalid port zero",
      { SMTP_HOST: "smtp.example.test", SMTP_PORT: "0", SMTP_FROM: "alerts@example.test" },
    ],
    [
      "invalid port above range",
      { SMTP_HOST: "smtp.example.test", SMTP_PORT: "65536", SMTP_FROM: "alerts@example.test" },
    ],
    [
      "non-numeric port",
      { SMTP_HOST: "smtp.example.test", SMTP_PORT: "abc", SMTP_FROM: "alerts@example.test" },
    ],
    [
      "invalid secure flag",
      { SMTP_HOST: "smtp.example.test", SMTP_SECURE: "maybe", SMTP_FROM: "alerts@example.test" },
    ],
    [
      "user without password",
      {
        SMTP_HOST: "smtp.example.test",
        SMTP_USER: "mailer",
        SMTP_PASSWORD: "",
        SMTP_FROM: "alerts@example.test",
      },
    ],
    [
      "password without user",
      {
        SMTP_HOST: "smtp.example.test",
        SMTP_USER: "",
        SMTP_PASSWORD: "s3cret",
        SMTP_FROM: "alerts@example.test",
      },
    ],
  ])("rejects %s", (_name, env) => {
    expect(getEmailConfig(env as Env)).toEqual({
      ok: false,
      reason: EMAIL_NOT_CONFIGURED_REASON,
    });
  });
});

describe("renderEmailMessage", () => {
  it("renders subject and plain-text body", () => {
    const content = renderEmailMessage(alert);

    expect(content.subject).toBe("[High] Build failed on main");
    expect(content.text).toContain("High: Build failed on main");
    expect(content.text).toContain("CI #12 failed");
    expect(content.text).toContain("https://github.com/acme/web/actions/runs/1");
    expect(content.text).toContain("Repository: acme/web");
    expect(content.text).toContain("Event: ci_run_succeeded");
    expect(content.text).toContain("Why: The deploy workflow exited with code 1.");
  });

  it("maps urgency labels and omits missing URLs", () => {
    const medium = renderEmailMessage({ ...alert, urgency: "medium", url: null });
    const low = renderEmailMessage({ ...alert, urgency: "low" });

    expect(medium.subject).toBe("[Medium] Build failed on main");
    expect(medium.text).not.toContain("https://");
    expect(medium.text).toContain("Medium: Build failed on main");
    expect(low.subject).toBe("[Low] Build failed on main");
  });

  it("falls back for an empty reason", () => {
    expect(renderEmailMessage({ ...alert, reason: "  " }).text).toContain("Why: No reason provided.");
  });

  it("collapses newlines in the subject and truncates long summaries", () => {
    const injected = renderEmailMessage({ ...alert, summary: "Line one\r\nBcc: evil@example.test" });
    expect(injected.subject).toBe("[High] Line one Bcc: evil@example.test");
    expect(injected.subject).not.toMatch(/[\r\n]/);

    const long = renderEmailMessage({ ...alert, summary: "S".repeat(300) });
    expect(long.subject.length).toBeLessThanOrEqual(210);
    expect(long.subject.endsWith("…")).toBe(true);
  });
});

describe("email target validation and availability", () => {
  const validTarget = { config: { to: "user@example.test" }, secret: null };

  it("accepts a valid recipient with no secret", () => {
    expect(validateEmailTarget(validTarget)).toBeNull();
    expect(emailSender.validateTarget(validTarget)).toBeNull();
  });

  it.each([
    ["missing recipient", { config: {}, secret: null }],
    ["invalid recipient", { config: { to: "not-an-email" }, secret: null }],
    ["extra config key", { config: { to: "user@example.test", cc: "x@example.test" }, secret: null }],
    ["unexpected secret", { config: { to: "user@example.test" }, secret: "secret" }],
  ])("rejects %s", (_name, target) => {
    expect(validateEmailTarget(target)).toContain("invalid");
  });

  it("reports availability based on SMTP environment configuration", () => {
    expect(emailSender.availability()).toEqual({
      available: false,
      reason: EMAIL_NOT_CONFIGURED_REASON,
    });

    setEmailEnv();

    expect(emailSender.availability()).toEqual({ available: true, reason: null });
  });
});

describe("emailSender.send", () => {
  const target = { config: { to: "user@example.test" }, secret: null };

  it("refuses to send when SMTP is not configured", async () => {
    const result = await emailSender.send(target, alert);

    expect(result).toEqual({
      ok: false,
      permanent: true,
      reason: EMAIL_NOT_CONFIGURED_REASON,
    });
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("refuses to send with an invalid target", async () => {
    setEmailEnv();

    const result = await emailSender.send({ config: { to: "bad" }, secret: null }, alert);

    expect(result).toEqual({
      ok: false,
      permanent: true,
      reason: "This email channel's saved settings are invalid. Update it and try again.",
    });
    expect(mocks.createTransport).not.toHaveBeenCalled();
  });

  it("sends with pooled SMTP settings and reuses the transporter for the same config", async () => {
    setEmailEnv();
    const transporter = mockTransporter();

    const first = await emailSender.send(target, alert);
    const second = await emailSender.send(
      { config: { to: "other@example.test" }, secret: null },
      { ...alert, urgency: "low" },
    );

    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true });
    expect(mocks.createTransport).toHaveBeenCalledTimes(1);
    const options = mocks.createTransport.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options).toMatchObject({
      host: "smtp.example.test",
      port: 587,
      secure: false,
      pool: true,
      maxConnections: 3,
      maxMessages: 50,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: { user: "mailer", pass: "s3cret" },
    });
    expect(transporter.sendMail).toHaveBeenCalledTimes(2);
    expect(transporter.sendMail).toHaveBeenNthCalledWith(1, {
      from: "alerts@example.test",
      to: "user@example.test",
      subject: "[High] Build failed on main",
      text: renderEmailMessage(alert).text,
    });
    expect(transporter.sendMail).toHaveBeenNthCalledWith(2, {
      from: "alerts@example.test",
      to: "other@example.test",
      subject: "[Low] Build failed on main",
      text: renderEmailMessage({ ...alert, urgency: "low" }).text,
    });
  });

  it("closes and replaces the cached transporter when SMTP settings change", async () => {
    setEmailEnv();
    const firstTransporter = mockTransporter();
    await emailSender.send(target, alert);

    setEmailEnv({ SMTP_HOST: "smtp2.example.test", SMTP_PORT: "465", SMTP_SECURE: "true" });
    const secondTransporter = mockTransporter();
    await emailSender.send(target, alert);

    expect(firstTransporter.close).toHaveBeenCalledTimes(1);
    expect(mocks.createTransport).toHaveBeenCalledTimes(2);
    expect(secondTransporter.sendMail).toHaveBeenCalledTimes(1);
    expect((mocks.createTransport.mock.calls[1]?.[0] as Record<string, unknown>).secure).toBe(true);
  });

  it("closes the pooled transporter explicitly", async () => {
    setEmailEnv();
    const transporter = mockTransporter();
    await emailSender.send(target, alert);

    closeEmailTransporter();

    expect(transporter.close).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "a network timeout",
      Object.assign(new Error("sensitive server details"), { code: "ETIMEDOUT" }),
      { ok: false, permanent: false, reason: "Couldn't reach the email server. Will try again." },
    ],
    [
      "a 4xx SMTP response",
      Object.assign(new Error("sensitive server details"), { responseCode: 421 }),
      {
        ok: false,
        permanent: false,
        reason: "The email server had a temporary problem. Will try again.",
      },
    ],
    [
      "a 5xx SMTP response",
      Object.assign(new Error("sensitive server details"), { responseCode: 535 }),
      {
        ok: false,
        permanent: true,
        reason: "The email server rejected this message. Check the sender and recipient settings.",
      },
    ],
    [
      "an authentication error",
      Object.assign(new Error("sensitive server details"), { code: "EAUTH" }),
      {
        ok: false,
        permanent: true,
        reason: "The email server rejected this message. Check the sender and recipient settings.",
      },
    ],
    [
      "an envelope error",
      Object.assign(new Error("sensitive server details"), { code: "EENVELOPE" }),
      {
        ok: false,
        permanent: true,
        reason: "The email server rejected this message. Check the sender and recipient settings.",
      },
    ],
    [
      "an unknown error",
      new Error("sensitive server details"),
      {
        ok: false,
        permanent: false,
        reason: "The email server had a temporary problem. Will try again.",
      },
    ],
  ])("classifies %s without leaking provider text", async (_name, error, expected) => {
    setEmailEnv();
    const sendMail = vi.fn().mockRejectedValue(error);
    mockTransporter(sendMail);

    const result = await emailSender.send(target, alert);

    expect(result).toEqual(expected);
    expect(JSON.stringify(result)).not.toContain("sensitive server details");
  });

  it("returns a permanent failure when the transporter cannot be created", async () => {
    setEmailEnv();
    mocks.createTransport.mockImplementation(() => {
      throw new Error("bad config");
    });

    const result = await emailSender.send(target, alert);

    expect(result).toEqual({
      ok: false,
      permanent: true,
      reason: "Couldn't send the email. Check the email server settings.",
    });
  });

  it("passes no auth option when SMTP credentials are omitted", async () => {
    setEmailEnv({ SMTP_USER: "", SMTP_PASSWORD: "" });
    mockTransporter();

    await emailSender.send(target, alert);

    const config = mocks.createTransport.mock.calls[0]?.[0] as EmailSmtpConfig & {
      auth?: unknown;
    };
    expect(config.auth).toBeUndefined();
  });
});
