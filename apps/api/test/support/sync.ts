// Helpers for battle-sync tests: a game API client that serves fixture text, a synthetic env,
// captured logs and table counts. Nothing here calls the real API.
import { env } from "cloudflare:workers";
import { vi } from "vitest";
import type { BattleSyncMessage, Env } from "../../src/env";
import { createGameApiClient } from "../../src/ingest/client";

export const OWNER = "#PQL00000";
export const SYNTHETIC_KEY = "test-battle-id-key-not-a-secret";
export const API_KEY = "test-api-key-not-a-secret";

/**
 * The test env with the synthetic owner tag (wrangler.jsonc's top-level tag is production's).
 * An override of `undefined` removes that binding.
 */
export function syncEnv(overrides: { [K in keyof Env]?: Env[K] | undefined } = {}): Env {
  const merged = { ...env, CR_PLAYER_TAG: OWNER, CR_API_KEY: API_KEY, ...overrides };
  const kept = Object.entries(merged).filter(([, value]) => value !== undefined);
  return Object.fromEntries(kept) as unknown as Env;
}

export const message = (includeProfile = false): BattleSyncMessage => ({
  kind: "battle-sync",
  scheduledTime: "2026-12-10T12:15:00.000Z",
  includeProfile,
});

/** A reply that never arrives: the request hangs until the client times out. */
export const HANG = { hang: true } as const;

/** A fixture body, an HTTP status (with an optional body), or a request that never answers. */
export type Reply = string | { status: number; body?: string } | typeof HANG;

export const isHang = (reply: Reply | undefined): reply is typeof HANG =>
  typeof reply === "object" && "hang" in reply;

/**
 * A client whose requests are answered by path: battle log and profile replies are taken from
 * the given queues in order (the last one repeats). Records every requested path.
 */
export function fixtureApi(replies: { battlelog?: Reply[]; player?: Reply[] }) {
  const calls: string[] = [];
  const queues = { battlelog: [...(replies.battlelog ?? [])], player: [...(replies.player ?? [])] };
  const api = createGameApiClient({
    baseUrl: "https://proxy.example.test/v1",
    apiKey: API_KEY,
    minIntervalMs: 0,
    maxRetries: 0,
    fetch: (input) => {
      const path = new URL(input instanceof Request ? input.url : input.toString()).pathname;
      calls.push(path);
      const queue = path.endsWith("/battlelog") ? queues.battlelog : queues.player;
      const reply = queue.length > 1 ? queue.shift() : queue[0];
      if (reply === undefined) return Promise.resolve(new Response("no fixture", { status: 404 }));
      if (isHang(reply)) return new Promise<Response>(() => undefined);
      const { status, body } = typeof reply === "string" ? { status: 200, body: reply } : reply;
      return Promise.resolve(new Response(body ?? "", { status }));
    },
  });
  return { api, calls };
}

/** Captures console output; `text()` is everything logged so far. */
export function captureLogs() {
  const spies = (["log", "warn", "error", "info", "debug"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation(() => undefined),
  );
  const lines = () => spies.flatMap((spy) => spy.mock.calls.map((args) => args.join(" ")));
  const events = () =>
    lines().flatMap((line) => {
      try {
        return [JSON.parse(line) as Record<string, unknown>];
      } catch {
        return [];
      }
    });
  return { text: () => lines().join("\n"), events };
}

export async function count(table: string, where = "1 = 1"): Promise<number> {
  const row = await env.DB.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).first<{
    n: number;
  }>();
  return row?.n ?? 0;
}

export async function clearSyncTables(): Promise<void> {
  await env.DB.batch(
    [
      "battle_player",
      "battle",
      "profile_snapshot",
      "raw_response",
      "quarantined_response",
      "sync_run",
    ].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
}

export interface SyncRunRow {
  outcome: string;
  battles_fetched: number | null;
  battles_new: number | null;
  profile_stored: number | null;
  include_profile: number;
  error_cause: string | null;
  scheduled_time: string;
  started_at: string | null;
  finished_at: string | null;
}

export async function syncRuns(): Promise<SyncRunRow[]> {
  const { results } = await env.DB.prepare("SELECT * FROM sync_run ORDER BY id").all<SyncRunRow>();
  return results;
}
