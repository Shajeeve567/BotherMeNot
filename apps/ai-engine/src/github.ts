import { createGithubApp, githubAppCredentialsFromEnv, type GithubApp } from "@bother-me-not/github";

let app: GithubApp | undefined;

/**
 * The AI engine's handle on the GitHub App, for reading more about an event than the webhook
 * carried. Created on first use; index.ts calls it at boot so bad credentials fail at startup.
 */
export function github(): GithubApp {
  app ??= createGithubApp(githubAppCredentialsFromEnv());
  return app;
}
