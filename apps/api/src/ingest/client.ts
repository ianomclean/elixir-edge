// The only module allowed to call the game API (ADR-0002, CLAUDE.md). Call it from jobs only,
// never from a user request path.
import type { z } from "zod";
import type { Env } from "../env";
import { fixtureFetch } from "./fixtures";
import {
  BattleLogSchema,
  CardsSchema,
  ClanMembersSchema,
  ClanRankingsSchema,
  ClanSchema,
  CurrentRiverRaceSchema,
  RiverRaceLogSchema,
  PathOfLegendPlayersSchema,
  PlayerSchema,
} from "./schemas";

/** Characters that can appear in a player or clan tag. */
const TAG_CHARS = /^[0289PYLQGRJCUV]+$/;

/**
 * Normalises a player or clan tag: trims, uppercases, maps letter O to zero and adds `#`.
 * Throws if the result contains characters a tag can't have.
 */
export function normaliseTag(raw: string): string {
  const body = raw.trim().toUpperCase().replace(/^#/, "").replaceAll("O", "0");
  if (!TAG_CHARS.test(body)) throw new InvalidTagError();
  return `#${body}`;
}

/** A normalised tag ready for a URL path: `#` becomes `%23`. */
export function encodeTag(raw: string): string {
  return encodeURIComponent(normaliseTag(raw));
}

/**
 * A tag with characters a tag can't have. Says only that a tag was invalid: the tag itself is
 * personal data and is never put in the message or any field, so it can't reach logs or Sentry.
 */
export class InvalidTagError extends Error {
  constructor() {
    super("Invalid tag");
    this.name = "InvalidTagError";
  }
}

/** A non-2xx response. Carries the status and path only, never request headers. */
export class GameApiError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
  ) {
    super(`Game API ${String(status)} for ${path}`);
    this.name = "GameApiError";
  }
}

/** The longest `Retry-After` the client will wait (U2). Longer asks fail the run instead. */
export const MAX_RETRY_AFTER_MS = 60_000;

/**
 * A 429 whose `Retry-After` asks for more than `MAX_RETRY_AFTER_MS` (U2). Not waited for: the
 * run fails and the next cron tick is the retry. Carries the status, path and asked wait only.
 */
export class GameApiRetryAfterTooLongError extends GameApiError {
  constructor(
    path: string,
    readonly retryAfterMs: number,
  ) {
    super(429, path);
    this.message = `Game API asked to wait ${String(retryAfterMs)} ms (over ${String(MAX_RETRY_AFTER_MS)}) for ${path}`;
    this.name = "GameApiRetryAfterTooLongError";
  }
}

/**
 * `Retry-After` in milliseconds from `nowMs`: delay-seconds or an HTTP date. 0 when absent or
 * unreadable, so the client's own exponential backoff applies.
 */
export function parseRetryAfter(value: string | null, nowMs: number): number {
  if (value === null) return 0;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? 0 : Math.max(0, at - nowMs);
}

/**
 * A request, or the reading of its body, that took longer than the client's timeout (#64). Not
 * retried: the next cron tick is the retry. Carries the path without its query and the timeout
 * only, never the URL, a header or any part of a body.
 */
export class GameApiTimeoutError extends Error {
  readonly path: string;
  constructor(
    path: string,
    readonly timeoutMs: number,
  ) {
    const bare = path.split("?")[0] ?? path;
    super(`Game API timed out after ${String(timeoutMs)} ms for ${bare}`);
    this.name = "GameApiTimeoutError";
    this.path = bare;
  }
}

/**
 * The largest response body the client reads, in bytes (U3). Also the cap on what raw-store.ts
 * keeps as raw or quarantined, so nothing larger is ever stored.
 */
export const MAX_RESPONSE_BYTES = 1_048_576;

/**
 * A 2xx response whose body is over `MAX_RESPONSE_BYTES` (U3). The rest of the body is not read,
 * and the run fails as an API error. Carries the path and the limit only, never any of the body.
 */
export class GameApiResponseTooLargeError extends Error {
  constructor(
    readonly path: string,
    readonly limitBytes: number,
  ) {
    super(`Game API response for ${path} is over ${String(limitBytes)} bytes`);
    this.name = "GameApiResponseTooLargeError";
  }
}

/**
 * Reads a body as UTF-8 text, as `res.text()` would, but stops and cancels it once it passes
 * `limitBytes`. A `Content-Length` already over the limit is refused before reading; when the
 * body is encoded that header is the compressed size, so only the count of read bytes is trusted.
 */
async function readCapped(res: Response, path: string, limitBytes: number): Promise<string> {
  const declared = Number(res.headers.get("Content-Length"));
  if (!res.headers.has("Content-Encoding") && declared > limitBytes) {
    await res.body?.cancel();
    throw new GameApiResponseTooLargeError(path, limitBytes);
  }
  if (!res.body) return "";
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limitBytes) {
      await reader.cancel();
      throw new GameApiResponseTooLargeError(path, limitBytes);
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
  parts.push(decoder.decode());
  return parts.join("");
}

/**
 * A 2xx response that wasn't JSON or didn't match its Zod schema. Carries the request path and
 * path-and-code issues only, never any part of the body, so it is safe to log or report.
 */
export class GameApiValidationError extends Error {
  constructor(
    readonly path: string,
    readonly issues: ValidationIssue[],
  ) {
    super(`Game API response for ${path} failed validation (${String(issues.length)} issues)`);
    this.name = "GameApiValidationError";
  }
}

/** A validation issue without the offending value or message, safe to log and store (R3). */
export interface ValidationIssue {
  path: (string | number)[];
  code: string;
}

/**
 * A fetch that returned 2xx. `raw` is the exact response text, for keeping (FR-009) or
 * quarantining (FR-018). It is never attached to an Error, so it can't reach error tracking.
 */
export type FetchResult<T> =
  | { ok: true; data: T; raw: string; fetchedAt: string }
  | { ok: false; issues: ValidationIssue[]; raw: string; fetchedAt: string };

/** Reduces Zod issues to path and code only. */
export function toValidationIssues(issues: readonly z.core.$ZodIssue[]): ValidationIssue[] {
  return issues.map((issue) => ({
    path: issue.path.map((key) => (typeof key === "number" ? key : String(key))),
    code: issue.code,
  }));
}

/** Validates response text: JSON first, then the schema. */
export function validateRaw<S extends z.ZodType>(
  schema: S,
  raw: string,
): { ok: true; data: z.infer<S> } | { ok: false; issues: ValidationIssue[] } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, issues: [{ path: [], code: "invalid_json" }] };
  }
  const parsed = schema.safeParse(json);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, issues: toValidationIssues(parsed.error.issues) };
}

export interface GameApiClientOptions {
  /** e.g. https://proxy.royaleapi.dev/v1 (from config, ADR-0002). */
  baseUrl: string;
  /** From the CR_API_KEY Wrangler secret. Never logged. */
  apiKey: string;
  fetch?: typeof fetch;
  /** Minimum gap between requests. Default 250 ms, i.e. at most 4 requests/second. */
  minIntervalMs?: number;
  /** Retries after HTTP 429 before giving up. Default 3. A `Retry-After` over 60 s is never waited for (U2). */
  maxRetries?: number;
  /** First backoff delay after a 429; doubles each retry. Default 1000 ms. */
  baseBackoffMs?: number;
  /**
   * Time allowed for each request, from sending it to reading the whole body. Default 10 000 ms,
   * well inside one queue invocation. Backoff and throttle waits are not counted.
   */
  timeoutMs?: number;
  /** Clock for fetch times. Default: the current time. */
  now?: () => Date;
}

export type GameApiClient = ReturnType<typeof createGameApiClient>;

export function createGameApiClient(options: GameApiClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));
  const minIntervalMs = options.minIntervalMs ?? 250;
  const maxRetries = options.maxRetries ?? 3;
  const baseBackoffMs = options.baseBackoffMs ?? 1000;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const now = options.now ?? (() => new Date());
  let nextSlot = 0;

  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Reserves the next request slot synchronously, so concurrent callers are spaced out too.
  async function throttle(): Promise<void> {
    const t = Date.now();
    const start = Math.max(t, nextSlot);
    nextSlot = start + minIntervalMs;
    if (start > t) await sleep(start - t);
  }

  type Attempt = { retryAfterMs: number } | { raw: string; fetchedAt: string };

  // One request and its body, aborted and rejected with GameApiTimeoutError after `timeoutMs`.
  // The race also covers a fetch that ignores its signal.
  async function attempt(path: string, mayRetry: boolean): Promise<Attempt> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new GameApiTimeoutError(path, timeoutMs));
        controller.abort();
      }, timeoutMs);
    });
    const request = (async (): Promise<Attempt> => {
      const res = await doFetch(`${baseUrl}${path}`, {
        headers: { Authorization: `Bearer ${options.apiKey}`, Accept: "application/json" },
        signal: controller.signal,
      });
      if (res.status === 429 && mayRetry) {
        // Release the connection before the backoff; the body is never needed.
        await res.body?.cancel();
        const retryAfterMs = parseRetryAfter(res.headers.get("Retry-After"), Date.now());
        if (retryAfterMs > MAX_RETRY_AFTER_MS) {
          throw new GameApiRetryAfterTooLongError(path, retryAfterMs);
        }
        return { retryAfterMs };
      }
      if (!res.ok) throw new GameApiError(res.status, path);
      const raw = await readCapped(res, path, MAX_RESPONSE_BYTES);
      return { raw, fetchedAt: now().toISOString() };
    })();
    // Once the timeout has won, the aborted request's own rejection is expected: swallow it.
    request.catch(() => undefined);
    try {
      return await Promise.race([request, timedOut]);
    } finally {
      clearTimeout(timer);
    }
  }

  // Fetches a path with throttling, a timeout and 429 backoff; returns the body of a 2xx response.
  async function getText(path: string): Promise<{ raw: string; fetchedAt: string }> {
    for (let n = 0; ; n++) {
      await throttle();
      const result = await attempt(path, n < maxRetries);
      if ("raw" in result) return result;
      await sleep(Math.max(baseBackoffMs * 2 ** n, result.retryAfterMs));
    }
  }

  // `toPath` runs inside the promise, so an invalid tag rejects rather than throwing synchronously.
  async function get<S extends z.ZodType>(toPath: () => string, schema: S): Promise<z.infer<S>> {
    const path = toPath();
    const { raw } = await getText(path);
    // validateRaw catches JSON.parse's SyntaxError, whose message would quote the body.
    const result = validateRaw(schema, raw);
    if (!result.ok) throw new GameApiValidationError(path, result.issues);
    return result.data;
  }

  // Like `get`, but returns the raw text and a validation result instead of throwing on invalid data.
  async function fetchWithRaw<S extends z.ZodType>(
    toPath: () => string,
    schema: S,
  ): Promise<FetchResult<z.infer<S>>> {
    const { raw, fetchedAt } = await getText(toPath());
    const result = validateRaw(schema, raw);
    return result.ok
      ? { ok: true, data: result.data, raw, fetchedAt }
      : { ok: false, issues: result.issues, raw, fetchedAt };
  }

  return {
    /** For battle sync: the owner's battle log with its raw body (research.md R3). */
    fetchBattleLog: (tag: string) =>
      fetchWithRaw(() => `/players/${encodeTag(tag)}/battlelog`, BattleLogSchema),
    /** For battle sync: the player profile with its raw body. */
    fetchPlayer: (tag: string) => fetchWithRaw(() => `/players/${encodeTag(tag)}`, PlayerSchema),
    /** F2 clan sync: the clan profile with its raw body. */
    fetchClan: (clanTag: string) => fetchWithRaw(() => `/clans/${encodeTag(clanTag)}`, ClanSchema),
    /** F2 clan sync: the member list with its raw body. */
    fetchClanMembers: (clanTag: string) =>
      fetchWithRaw(() => `/clans/${encodeTag(clanTag)}/members`, ClanMembersSchema),
    /** F2 river race sync: the current race with its raw body. A 404 means no current race. */
    fetchCurrentRiverRace: (clanTag: string) =>
      fetchWithRaw(() => `/clans/${encodeTag(clanTag)}/currentriverrace`, CurrentRiverRaceSchema),
    /** F2 race log sync: finished races with the raw body. */
    fetchRiverRaceLog: (clanTag: string) =>
      fetchWithRaw(() => `/clans/${encodeTag(clanTag)}/riverracelog`, RiverRaceLogSchema),
    /** F3 clan ranking sync: a location's clans by clan score, with the raw body. */
    fetchClanRankings: (locationId: number) =>
      fetchWithRaw(
        () => `/locations/${String(locationId)}/rankings/clans?limit=1000`,
        ClanRankingsSchema,
      ),
    /** F4 top-deck sample: a location's top Path of Legends players, with the raw body. */
    fetchPathOfLegendPlayers: (location: number | "global", limit: number) =>
      fetchWithRaw(
        () => `/locations/${String(location)}/pathoflegend/players?limit=${String(limit)}`,
        PathOfLegendPlayersSchema,
      ),
    /** F4 top-deck sample: a top player's battle log. Its battles are never stored. */
    fetchTopPlayerLog: (tag: string) =>
      fetchWithRaw(() => `/players/${encodeTag(tag)}/battlelog`, BattleLogSchema),
    /** F3 card list sync: every card with its raw body. */
    fetchCards: () => fetchWithRaw(() => "/cards", CardsSchema),
    getPlayer: (tag: string) => get(() => `/players/${encodeTag(tag)}`, PlayerSchema),
    getBattleLog: (tag: string) =>
      get(() => `/players/${encodeTag(tag)}/battlelog`, BattleLogSchema),
    getClan: (tag: string) => get(() => `/clans/${encodeTag(tag)}`, ClanSchema),
    getCurrentRiverRace: (clanTag: string) =>
      get(() => `/clans/${encodeTag(clanTag)}/currentriverrace`, CurrentRiverRaceSchema),
    getCards: () => get(() => "/cards", CardsSchema),
    getPathOfLegendPlayers: (locationId: number, limit = 200) =>
      get(
        () => `/locations/${String(locationId)}/pathoflegend/players?limit=${String(limit)}`,
        PathOfLegendPlayersSchema,
      ),
  };
}

/** Live mode was asked for without a key. Never fall back to fixtures or an unauthenticated call. */
export class MissingApiKeyError extends Error {
  constructor() {
    super("CR_API_MODE is live but the CR_API_KEY secret is not set");
    this.name = "MissingApiKeyError";
  }
}

/**
 * The client jobs should use: live with CR_API_KEY in production, recorded fixtures in the
 * preview Worker (CR_API_MODE "fixtures"). Throws on a missing key or an unknown mode.
 */
export function gameApiFromEnv(
  env: Pick<Env, "CR_API_MODE" | "CR_API_BASE_URL" | "CR_API_KEY">,
): GameApiClient {
  switch (env.CR_API_MODE) {
    case "fixtures":
      return createGameApiClient({
        baseUrl: env.CR_API_BASE_URL,
        apiKey: "",
        fetch: fixtureFetch,
        minIntervalMs: 0,
      });
    case "live":
      if (!env.CR_API_KEY) throw new MissingApiKeyError();
      return createGameApiClient({ baseUrl: env.CR_API_BASE_URL, apiKey: env.CR_API_KEY });
    default:
      throw new Error(`Unknown CR_API_MODE: ${JSON.stringify(env.CR_API_MODE)}`);
  }
}
