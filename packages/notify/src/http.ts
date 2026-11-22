/**
 * What happened when we POSTed. Senders turn this into a SendResult with their own wording;
 * this file stays platform-neutral so Discord, Teams, etc. can reuse it.
 */
export type HttpOutcome =
  | { kind: "ok" }
  | { kind: "network" } // timeout, DNS failure, connection refused, or a redirect
  | { kind: "status"; status: number };

const TIMEOUT_MS = 10_000;

export async function postJson(url: string, body: unknown): Promise<HttpOutcome> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // The URL was checked before saving; refusing redirects stops a response from
      // sending us somewhere that check never saw.
      redirect: "error",
    });
  } catch {
    return { kind: "network" };
  }

  // We never use the response body (it must not reach users or logs), but it has to be
  // consumed or discarded so the connection can be reused.
  await res.body?.cancel();

  return res.ok ? { kind: "ok" } : { kind: "status", status: res.status };
}

/** True when trying again later could succeed: rate limits and server-side errors. */
export function isTemporaryStatus(status: number): boolean {
  return status === 429 || status >= 500;
}
