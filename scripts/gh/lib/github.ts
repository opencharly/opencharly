/**
 * github.ts — the ONE GitHub client of the umbrella's watcher and coordination tools
 * (opencharly/opencharly#1140). Every harness reaches GitHub through this module:
 * OpenCode and pi in-process, and Claude Code, Codex and DeepSeek Harness
 * through `scripts/gh/cli.ts`.
 *
 * AUTH — `GITHUB_TOKEN` / `GH_TOKEN` when set, else the `gh` CLI's stored token
 * (`gh auth token`, one async `execFile`). REST is `https://api.github.com`; GraphQL is
 * `<REST>/graphql`. `GITHUB_API_URL` overrides the base (GitHub Enterprise, tests).
 *
 * RATE LIMITS — ONE policy, used by every caller:
 *   * any 429, a 403 that carries `retry-after`, reads a quota of 0 or names a rate limit, a
 *     GraphQL `RATE_LIMITED` error, or an error message about a rate limit throws
 *     `RateLimitedError`, naming the limit, resource and quota GitHub reported. It is never
 *     retried as "no event": the CLI exits 7 and the in-process callers surface it;
 *   * the remaining quota is read from each response's own `x-ratelimit-remaining`
 *     header (free, no extra call). Below `RATE_FLOOR` the watch backs off by
 *     `BACKOFF_FACTOR`, capped at `MAX_BACKOFF_S`.
 *
 * AN OUTAGE — a REST read waits until GitHub serves it, for at most `READ_DEADLINE_S`
 * (`untilServed`). A write is sent once, because GitHub may have taken it before it failed to
 * answer, and a GraphQL query is sent once, because a 502 there says that the query is too big.
 *
 * CANCELLATION — every call takes an optional `AbortSignal`, threaded into `fetch`.
 */
import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

export const DEFAULT_API = "https://api.github.com";

/** Core-quota floor below which a watch backs off instead of polling. */
export const RATE_FLOOR = 200;

/** Backoff multiplier applied to the poll interval when below `RATE_FLOOR`. */
export const BACKOFF_FACTOR = 2;

/** Backoff ceiling, seconds. */
export const MAX_BACKOFF_S = 600;

/** How long a REST read waits for GitHub to serve it, and how often it asks, in seconds. */
export const READ_DEADLINE_S = 120;
export const READ_INTERVAL_S = 5;

let cachedToken: string | undefined;

/**
 * Resolve a token: `GITHUB_TOKEN` / `GH_TOKEN`, else the `gh` CLI's stored token. With none it
 * throws: an anonymous request gets 60 an hour per IP. A failed lookup is not remembered.
 */
export async function resolveToken(): Promise<string> {
  const env = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (env) return env;
  if (cachedToken) return cachedToken;
  cachedToken = await new Promise<string>((resolve) => {
    execFile("gh", ["auth", "token"], { encoding: "utf8" }, (err, stdout) =>
      resolve(err ? "" : String(stdout).trim()),
    );
  });
  if (!cachedToken) throw new GhError(401, "no GitHub token — set GH_TOKEN or run `gh auth login`");
  return cachedToken;
}

/** A non-2xx GitHub API response, or a network failure (status 0). */
export class GhError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "GhError";
  }
}

/** A request that got no response: `fetch` says only "fetch failed" and keeps the reason
 *  (a connect timeout, a refused connection, a failed lookup) in `cause`. */
function networkError(err: any): GhError {
  const why = [err?.cause?.code, err?.cause?.message].filter(Boolean).join(" ");
  return new GhError(0, `network error: ${err?.message ?? String(err)}${why ? ` (${why})` : ""}`);
}

/** A rate-limit condition. Never swallowed, never retried as "no event". */
export class RateLimitedError extends Error {
  /** Unix seconds when the quota resets (0 when unknown). */
  resetAt: number;
  kind: "rest" | "graphql";
  constructor(kind: "rest" | "graphql", resetAt: number, message: string) {
    super(message);
    this.resetAt = resetAt;
    this.kind = kind;
    this.name = "RateLimitedError";
  }
}

/** The REST base (overridable) and its GraphQL endpoint. */
export function apiBase(): string {
  return process.env.GITHUB_API_URL || DEFAULT_API;
}
export function graphqlUrl(): string {
  return `${apiBase()}/graphql`;
}

async function authHeaders(): Promise<Record<string, string>> {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `token ${await resolveToken()}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "opencharly-gh-tools",
  };
}

const headerEpoch = (res: Response): number => {
  const r = res.headers.get("x-ratelimit-reset");
  const n = r ? Number(r) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const headerRemaining = (res: Response): number | null => {
  const r = res.headers.get("x-ratelimit-remaining");
  const n = r ? Number(r) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** A response's rate-limit metadata, read from its headers. */
export interface RateInfo {
  /** Core-quota remaining, or null when the header was absent. */
  remaining: number | null;
  /** Unix seconds when the quota resets, or 0 when unknown. */
  resetAt: number;
}

export interface GhOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

/** Whether a response refuses for a rate limit, primary or secondary. */
async function refusedForRate(res: Response): Promise<boolean> {
  if (res.status === 429) return true;
  if (res.status !== 403) return false;
  return headerRemaining(res) === 0 || res.headers.has("retry-after") || /rate limit/i.test(await res.clone().text());
}

/**
 * The error of a rate limit. It waits for what GitHub says: `retry-after`, else the quota's
 * reset; a secondary limit with quota left and neither waits the documented minute.
 */
function rateLimited(kind: "rest" | "graphql", res: Response, why: string, secondary = false): RateLimitedError {
  const now = Math.floor(Date.now() / 1000);
  const resetAt = res.headers.has("retry-after")
    ? now + Number(res.headers.get("retry-after"))
    : secondary && headerRemaining(res) !== 0
      ? now + 60
      : headerEpoch(res);
  const h = (name: string) => res.headers.get(`x-ratelimit-${name}`) ?? "?";
  return new RateLimitedError(kind, resetAt, `${why} (resource=${h("resource")} remaining=${h("remaining")}/${h("limit")})`);
}

/** Whether a failure says that GitHub is not serving requests, and nothing about the request. */
export function notServed(e: unknown): e is GhError {
  return e instanceof GhError && [0, 502, 503, 504].includes(e.status);
}

/**
 * Wait until GitHub serves a read, with `READ_DEADLINE_S` as the deadline. Every other failure
 * is thrown at once, and so is the last one when the deadline is over: it stays a failure.
 */
export async function untilServed<T>(
  read: () => Promise<T>,
  now: () => number = Date.now,
  pause: (ms: number) => Promise<unknown> = sleep,
  say: (line: string) => void = (line) => console.error(line),
): Promise<T> {
  const deadline = now() + READ_DEADLINE_S * 1000;
  for (;;) {
    try {
      return await read();
    } catch (e) {
      if (!notServed(e)) throw e;
      if (now() + READ_INTERVAL_S * 1000 > deadline) {
        throw new GhError(e.status, `GitHub did not serve the read within ${READ_DEADLINE_S} s: ${e.message}`);
      }
      say(`waiting for GitHub to serve a read (until ${new Date(deadline).toISOString()}): ${e.message}`);
      await pause(READ_INTERVAL_S * 1000);
    }
  }
}

/** Perform one REST request, returning the raw `Response` (2xx only). A read waits out an outage. */
export async function ghFetch(path: string, opts: GhOptions = {}): Promise<Response> {
  if ((opts.method ?? "GET") !== "GET") return send(path, opts);
  return untilServed(() => send(path, opts), Date.now, (ms) => sleep(ms, undefined, { signal: opts.signal }));
}

/** Send one REST request, once. */
async function send(path: string, opts: GhOptions): Promise<Response> {
  const headers = await authHeaders();
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(apiBase() + path, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch (err: any) {
    if (opts.signal?.aborted) throw err;
    throw networkError(err);
  }
  if (await refusedForRate(res)) throw rateLimited("rest", res, `REST ${res.status}`, res.status === 403);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new GhError(res.status, `${opts.method ?? "GET"} ${path} → ${res.status} ${text.slice(0, 300)}`);
  }
  return res;
}

/** Perform one REST request and parse the JSON body. */
export async function ghJson<T = any>(path: string, opts: GhOptions = {}): Promise<T> {
  return (await ghFetch(path, opts)).json() as Promise<T>;
}

/** Perform one GraphQL query. Partial `data` with field errors is returned as data. */
export async function ghGraphql(
  query: string,
  variables: Record<string, unknown>,
  opts: { signal?: AbortSignal } = {},
): Promise<{ data: any; rate: RateInfo }> {
  const headers = await authHeaders();
  headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(graphqlUrl(), {
      method: "POST",
      headers,
      body: JSON.stringify({ query, variables }),
      signal: opts.signal,
    });
  } catch (err: any) {
    if (opts.signal?.aborted) throw err;
    throw networkError(err);
  }
  const rate: RateInfo = { remaining: headerRemaining(res), resetAt: headerEpoch(res) };
  if (await refusedForRate(res)) throw rateLimited("graphql", res, `GraphQL HTTP ${res.status}`, res.status === 403);
  const body: any = await res.json().catch(() => ({}));
  const errors: any[] = Array.isArray(body?.errors) ? body.errors : [];
  for (const e of errors) {
    const type = String(e?.type ?? e?.extensions?.code ?? "");
    if (type === "RATE_LIMITED" || /rate limit/i.test(String(e?.message ?? ""))) {
      const message = String(e?.message ?? "");
      throw rateLimited("graphql", res, `GraphQL RATE_LIMITED: ${message}`, /secondary rate limit/i.test(message));
    }
  }
  if (!body?.data) {
    const msg = errors.map((e) => e?.message).filter(Boolean).join("; ") || `GraphQL HTTP ${res.status}`;
    throw new GhError(res.status, `GraphQL query failed: ${msg}`);
  }
  return { data: body.data, rate };
}

/** Human-readable rate-limit message (used verbatim by every caller). */
export function rateLimitMessage(e: RateLimitedError): string {
  const when = e.resetAt > 0 ? ` resets at ${new Date(e.resetAt * 1000).toISOString()}` : "";
  return `RATE-LIMITED (${e.kind}) — ${e.message}.${when} No retry (fail hard).`;
}
