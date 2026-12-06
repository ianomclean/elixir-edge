// The only module allowed to call the game API (ADR-0002, CLAUDE.md). Call it from jobs only,
// never from a user request path.
import type { z } from "zod";
import type { Env } from "../env";
import { fixtureFetch } from "./fixtures";
import {
  BattleLogSchema,
  CardsSchema,
  ClanSchema,
  CurrentRiverRaceSchema,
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
  if (!TAG_CHARS.test(body)) throw new InvalidTagError(raw);
  return `#${body}`;
}

/** A normalised tag ready for a URL path: `#` becomes `%23`. */
export function encodeTag(raw: string): string {
  return encodeURIComponent(normaliseTag(raw));
}

export class InvalidTagError extends Error {
  constructor(readonly tag: string) {
    super(`Invalid tag: ${JSON.stringify(tag)}`);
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

/** A response that didn't match its Zod schema. */
export class GameApiValidationError extends Error {
  constructor(
    readonly path: string,
    readonly issues: z.core.$ZodIssue[],
  ) {
    super(`Game API response for ${path} failed validation (${String(issues.length)} issues)`);
    this.name = "GameApiValidationError";
  }
}

export interface GameApiClientOptions {
  /** e.g. https://proxy.royaleapi.dev/v1 (from config, ADR-0002). */
  baseUrl: string;
  /** From the CR_API_KEY Wrangler secret. Never logged. */
  apiKey: string;
  fetch?: typeof fetch;
  /** Minimum gap between requests. Default 250 ms, i.e. at most 4 requests/second. */
  minIntervalMs?: number;
  /** Retries after HTTP 429 before giving up. Default 3. */
  maxRetries?: number;
  /** First backoff delay after a 429; doubles each retry. Default 1000 ms. */
  baseBackoffMs?: number;
}

export type GameApiClient = ReturnType<typeof createGameApiClient>;

export function createGameApiClient(options: GameApiClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));
  const minIntervalMs = options.minIntervalMs ?? 250;
  const maxRetries = options.maxRetries ?? 3;
  const baseBackoffMs = options.baseBackoffMs ?? 1000;
  let nextSlot = 0;

  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Reserves the next request slot synchronously, so concurrent callers are spaced out too.
  async function throttle(): Promise<void> {
    const t = Date.now();
    const start = Math.max(t, nextSlot);
    nextSlot = start + minIntervalMs;
    if (start > t) await sleep(start - t);
  }

  // `toPath` runs inside the promise, so an invalid tag rejects rather than throwing synchronously.
  async function get<S extends z.ZodType>(toPath: () => string, schema: S): Promise<z.infer<S>> {
    const path = toPath();
    for (let attempt = 0; ; attempt++) {
      await throttle();
      const res = await doFetch(`${baseUrl}${path}`, {
        headers: { Authorization: `Bearer ${options.apiKey}`, Accept: "application/json" },
      });
      if (res.status === 429 && attempt < maxRetries) {
        const retryAfterMs = Number(res.headers.get("Retry-After") ?? 0) * 1000;
        await sleep(Math.max(baseBackoffMs * 2 ** attempt, retryAfterMs || 0));
        continue;
      }
      if (!res.ok) throw new GameApiError(res.status, path);
      const parsed = schema.safeParse(await res.json());
      if (!parsed.success) throw new GameApiValidationError(path, parsed.error.issues);
      return parsed.data;
    }
  }

  return {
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
