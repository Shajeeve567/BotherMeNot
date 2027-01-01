import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMAIL_NOT_CONFIGURED_REASON } from "../src/email-config.js";
import { getSender, listChannelCapabilities } from "../src/registry.js";

const SMTP_ENV_KEYS = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_FROM",
] as const;

function clearEmailEnv(): void {
  for (const key of SMTP_ENV_KEYS) vi.stubEnv(key, "");
}

beforeEach(() => {
  clearEmailEnv();
});

describe("getSender", () => {
  it("returns senders for all supported channel types", () => {
    for (const type of ["slack", "discord", "email"] as const) {
      expect(getSender(type)?.type).toBe(type);
    }
  });

  it.each(["telegram", "webhook", "__proto__", "toString", ""])(
    "returns undefined for %j",
    (type) => {
      expect(getSender(type)).toBeUndefined();
    },
  );
});

describe("listChannelCapabilities", () => {
  it("lists Slack and Discord as available and reflects unconfigured email", () => {
    expect(listChannelCapabilities()).toEqual([
      { type: "slack", available: true, reason: null },
      { type: "discord", available: true, reason: null },
      { type: "email", available: false, reason: EMAIL_NOT_CONFIGURED_REASON },
    ]);
  });

  it("lists email as available once SMTP is configured", () => {
    vi.stubEnv("SMTP_HOST", "smtp.example.test");
    vi.stubEnv("SMTP_FROM", "alerts@example.test");

    expect(listChannelCapabilities()).toEqual([
      { type: "slack", available: true, reason: null },
      { type: "discord", available: true, reason: null },
      { type: "email", available: true, reason: null },
    ]);
  });
});
