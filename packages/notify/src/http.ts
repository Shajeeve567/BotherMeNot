export type HttpOutcome =
  | { kind: "ok" }
  | { kind: "network" }
  | { kind: "status"; status: number; retryAfterMs: number | null };

const TIMEOUT_MS = 10_000;
export const RETRY_AFTER_MIN_MS = 1_000;
export const RETRY_AFTER_MAX_MS = 60 * 60 * 1000;
const MAX_RETRY_BODY_BYTES = 16 * 1024;

function clampRetryAfterMs(ms: number): number | null {
  if (!Number.isFinite(ms)) return null;
  return Math.min(RETRY_AFTER_MAX_MS, Math.max(RETRY_AFTER_MIN_MS, ms));
}

function retryAfterFromSeconds(seconds: number): number | null {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  const ms = seconds * 1000;
  if (ms >= RETRY_AFTER_MAX_MS) return RETRY_AFTER_MAX_MS;
  return clampRetryAfterMs(ms);
}

export function parseRetryAfterHeader(value: string | null, nowMs = Date.now()): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return seconds < 0 ? null : retryAfterFromSeconds(seconds);
  }
  const dateMs = Date.parse(trimmed);
  if (!Number.isFinite(dateMs)) return null;
  return clampRetryAfterMs(dateMs - nowMs);
}

async function cancelBody(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {}
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string | null> {
  const body = res.body;
  if (!body) return null;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {}
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } catch {
    return null;
  } finally {
    try {
      reader.releaseLock();
    } catch {}
  }
}

async function parseRetryAfterBody(res: Response): Promise<number | null> {
  const text = await readBoundedText(res, MAX_RETRY_BODY_BYTES);
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return null;
    const seconds = (parsed as { retry_after?: unknown }).retry_after;
    if (typeof seconds !== "number") return null;
    return retryAfterFromSeconds(seconds);
  } catch {
    return null;
  }
}

export async function postJson(url: string, body: unknown): Promise<HttpOutcome> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
  } catch {
    return { kind: "network" };
  }

  if (res.ok) {
    await cancelBody(res);
    return { kind: "ok" };
  }

  if (res.status === 429) {
    const headerMs = parseRetryAfterHeader(res.headers.get("retry-after"));
    const bodyMs = await parseRetryAfterBody(res);
    const retryAfterMs =
      headerMs === null ? bodyMs : bodyMs === null ? headerMs : Math.max(headerMs, bodyMs);
    return { kind: "status", status: 429, retryAfterMs };
  }

  await cancelBody(res);
  return { kind: "status", status: res.status, retryAfterMs: null };
}

export function isTemporaryStatus(status: number): boolean {
  return status === 429 || status >= 500;
}
