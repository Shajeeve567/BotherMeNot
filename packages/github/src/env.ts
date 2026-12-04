import { createPrivateKey } from "node:crypto";
import type { GithubAppCredentials } from "./app.js";

/**
 * Reads GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY (a base64-encoded PEM) and checks the key
 * parses. Call it at boot so a bad key fails at startup, not on the first event.
 */
export function githubAppCredentialsFromEnv(): GithubAppCredentials {
  const appId = process.env.GITHUB_APP_ID;
  const encoded = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!appId) throw new Error("Missing required env var: GITHUB_APP_ID");
  if (!encoded) throw new Error("Missing required env var: GITHUB_APP_PRIVATE_KEY");

  // Buffer.from(..., "base64") never throws on bad input, so parse the key to be sure
  const privateKey = Buffer.from(encoded, "base64").toString("utf8");
  try {
    createPrivateKey(privateKey);
  } catch {
    throw new Error("GITHUB_APP_PRIVATE_KEY is not a valid base64-encoded PEM private key");
  }
  return { appId, privateKey };
}
