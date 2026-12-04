import { createAppAuth } from "@octokit/auth-app";

const GITHUB_API = "https://api.github.com";
const MAX_PAGES = 10; // 1000 repos is plenty for a picker
const TIMEOUT_MS = 10_000;

export interface GithubAppCredentials {
  appId: string;
  /** PEM text, already decoded. */
  privateKey: string;
}

export interface GithubInstallation {
  id: string;
  accountId: string;
  accountType: string; // "User" | "Organization"
}

export interface GithubRepo {
  id: string;
  fullName: string;
  private: boolean;
}

/**
 * The outcome of reading something as an installation. Callers that only want extra context
 * (the AI engine) treat every failure the same way: carry on without it.
 * - forbidden: the installation hasn't granted the permission (or hasn't accepted an update),
 *   or the repo isn't one the installation was given
 * - not_found: the thing doesn't exist (e.g. a repo with no README)
 * - unavailable: GitHub didn't answer in time, a 5xx, or the token couldn't be minted
 */
export type GithubResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; reason: "forbidden" | "not_found" | "unavailable" | "error" };

/**
 * One GitHub App, two kinds of credential:
 * - app JWT (from the private key): only for /app/* endpoints, e.g. "which installations exist?"
 * - installation token (minted per installation, ~1 hour): reads the repos that installation granted.
 * @octokit/auth-app caches installation tokens, so asking for one per call is cheap.
 * acts as a factory method - encompasses all the useful functions
 */
export function createGithubApp(credentials: GithubAppCredentials) {
  const auth = createAppAuth({ appId: credentials.appId, privateKey: credentials.privateKey });

  async function request(path: string, token: string): Promise<Response> {
    return fetch(`${GITHUB_API}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "bother-me-not",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  async function installationToken(installationId: string): Promise<string | null> {
    try {
      const { token } = await auth({ type: "installation", installationId: Number(installationId) });
      return token;
    } catch {
      return null; // installation deleted, or the app's credentials are wrong
    }
  }

  /**
   * GET a JSON resource as an installation, e.g. `/repos/owner/name/pulls/12/files`.
   * Never throws: failures come back as `{ ok: false }`.
   */
  async function installationGet<T>(installationId: string, path: string): Promise<GithubResult<T>> {
    const token = await installationToken(installationId);
    if (!token) return { ok: false, status: 0, reason: "unavailable" };

    let res: Response;
    try {
      res = await request(path, token);
    } catch {
      return { ok: false, status: 0, reason: "unavailable" };
    }

    if (res.ok) return { ok: true, data: (await res.json()) as T };
    await res.body?.cancel();
    if (res.status === 403) return { ok: false, status: 403, reason: "forbidden" };
    if (res.status === 404) return { ok: false, status: 404, reason: "not_found" };
    if (res.status >= 500) return { ok: false, status: res.status, reason: "unavailable" };
    return { ok: false, status: res.status, reason: "error" };
  }

  /** Asks GitHub (as the app) about an installation. Null if it doesn't exist (spoofed or uninstalled). */
  async function getInstallation(installationId: string): Promise<GithubInstallation | null> {
    const { token } = await auth({ type: "app" });
    const res = await request(`/app/installations/${encodeURIComponent(installationId)}`, token);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub installation lookup failed: ${res.status}`);

    const body = (await res.json()) as { id: number; account: { id: number; type: string } | null };
    if (!body.account) return null;
    return { id: String(body.id), accountId: String(body.account.id), accountType: body.account.type };
  }

  /** Repos the installation can see right now. Null if the installation is gone. */
  async function listInstallationRepos(installationId: string): Promise<GithubRepo[] | null> {
    const token = await installationToken(installationId);
    if (!token) return null;

    const repos: GithubRepo[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await request(`/installation/repositories?per_page=100&page=${page}`, token);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`GitHub repository listing failed: ${res.status}`);

      const body = (await res.json()) as { repositories: { id: number; full_name: string; private: boolean }[] };
      for (const r of body.repositories) repos.push({ id: String(r.id), fullName: r.full_name, private: r.private });
      if (body.repositories.length < 100) break;
    }
    return repos;
  }

  /**
   * Finds the app installation on a GitHub account (by numeric account id), or null if the
   * app isn't installed there. The app JWT only works on /app/* endpoints, so this pages
   * through the app's own installations; fine while installs are few.
   */
  async function findInstallationForAccount(accountId: string): Promise<GithubInstallation | null> {
    const { token } = await auth({ type: "app" });

    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await request(`/app/installations?per_page=100&page=${page}`, token);
      if (!res.ok) throw new Error(`GitHub installation listing failed: ${res.status}`);

      const body = (await res.json()) as { id: number; account: { id: number; type: string } | null }[];
      const match = body.find((i) => i.account && String(i.account.id) === accountId);
      if (match?.account) return { id: String(match.id), accountId, accountType: match.account.type };
      if (body.length < 100) break;
    }
    return null;
  }

  return { installationGet, getInstallation, listInstallationRepos, findInstallationForAccount };
}

export type GithubApp = ReturnType<typeof createGithubApp>;
