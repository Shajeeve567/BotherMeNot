import { createGithubApp } from "@bother-me-not/github";
import { config } from "../../config.js";

/** The API's handle on the GitHub App. The logic lives in packages/github, shared with the AI engine. */
export const github = createGithubApp(config.githubApp);

export const { getInstallation, listInstallationRepos, findInstallationForAccount } = github;
