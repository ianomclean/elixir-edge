// Replay (research.md R6, FR-010): re-validates kept responses with the current schema and stores
// them through the same idempotent paths as a live fetch, so replay never duplicates. With
// raw-store.ts, the only reader of raw and quarantined responses
// (test/architecture/raw-access.test.ts). Bodies are never logged.
import type { z } from "zod";
import { storeBattleLog } from "../battles/store";
import { validateRaw } from "./client";
import { normaliseProfile, storeSnapshot } from "./profile";
import { gunzip, keepRaw, PARSER_VERSION, type BlobValue, type Endpoint } from "./raw-store";
import { BattleLogSchema, PlayerSchema, type BattleLog, type Player } from "./schemas";

/** Raw responses re-parsed per run after a PARSER_VERSION bump (CPU budget, research.md R7). */
export const RAW_REPLAYS_PER_RUN = 2;

export interface ReplaySchemas {
  battlelog?: z.ZodType<BattleLog>;
  player?: z.ZodType<Player>;
}

export interface ReplayDeps {
  key: CryptoKey;
  ownerTag: string;
  now: () => Date;
  schemas: ReplaySchemas;
  /** Default: PARSER_VERSION. Tests raise it to simulate a fix PR. */
  parserVersion?: number;
}

export interface QuarantineReplay {
  source: "quarantine";
  endpoint: Endpoint;
  /** False when the response is still invalid; it stays pending until it expires. */
  replayed: boolean;
  battlesNew: number;
}

export interface RawReplay {
  source: "raw";
  /** Raw responses re-parsed this run. */
  replayed: number;
  battlesNew: number;
}

interface KeptResponse {
  id: number;
  endpoint: Endpoint;
  tag: string;
  fetched_at: string;
  body: BlobValue;
}

/**
 * Re-validates a kept response and stores it as a live fetch would: battles stored at, and
 * snapshots taken at, its fetch time. Null when it is still invalid.
 */
async function storeResponse(
  db: D1Database,
  deps: ReplayDeps,
  row: KeptResponse,
  raw: string,
): Promise<{ battlesNew: number } | null> {
  if (row.endpoint === "player") {
    const result = validateRaw(deps.schemas.player ?? PlayerSchema, raw);
    if (!result.ok) return null;
    await storeSnapshot(db, normaliseProfile(result.data, row.fetched_at));
    return { battlesNew: 0 };
  }
  // F2 endpoints are replayed from T018 on; until then they stay pending, or are stamped.
  if (row.endpoint !== "battlelog") return null;
  const result = validateRaw(deps.schemas.battlelog ?? BattleLogSchema, raw);
  if (!result.ok) return null;
  const counts = await storeBattleLog(db, deps.key, deps.ownerTag, result.data, row.fetched_at);
  return { battlesNew: counts.new };
}

/** Retries the oldest pending quarantined response (one per run). Null when none is pending. */
export async function replayQuarantine(
  db: D1Database,
  deps: ReplayDeps,
): Promise<QuarantineReplay | null> {
  const row = await db
    .prepare(
      `SELECT id, endpoint, tag, fetched_at, body FROM quarantined_response
       WHERE status = 'pending' ORDER BY fetched_at, id LIMIT 1`,
    )
    .first<KeptResponse>();
  if (!row) return null;
  const raw = await gunzip(row.body);
  const stored = await storeResponse(db, deps, row, raw);
  if (!stored) {
    return { source: "quarantine", endpoint: row.endpoint, replayed: false, battlesNew: 0 };
  }
  await keepRaw(
    db,
    { endpoint: row.endpoint, tag: row.tag, fetchedAt: row.fetched_at, raw },
    deps.parserVersion ?? PARSER_VERSION,
  );
  await db
    .prepare("UPDATE quarantined_response SET status = 'replayed', replayed_at = ? WHERE id = ?")
    .bind(deps.now().toISOString(), row.id)
    .run();
  return { source: "quarantine", endpoint: row.endpoint, replayed: true, ...stored };
}

/**
 * Re-parses up to RAW_REPLAYS_PER_RUN raw responses kept by an older parser, oldest first, then
 * stamps them with the current version. A response the current schema rejects is stamped too:
 * its data was already stored by the parser that accepted it.
 */
export async function replayRaw(db: D1Database, deps: ReplayDeps): Promise<RawReplay> {
  const version = deps.parserVersion ?? PARSER_VERSION;
  const { results } = await db
    .prepare(
      `SELECT id, endpoint, tag, fetched_at, body FROM raw_response
       WHERE parser_version < ? ORDER BY fetched_at, id LIMIT ?`,
    )
    .bind(version, RAW_REPLAYS_PER_RUN)
    .all<KeptResponse>();
  let battlesNew = 0;
  for (const row of results) {
    const stored = await storeResponse(db, deps, row, await gunzip(row.body));
    battlesNew += stored?.battlesNew ?? 0;
    await db
      .prepare("UPDATE raw_response SET parser_version = ? WHERE id = ?")
      .bind(version, row.id)
      .run();
  }
  return { source: "raw", replayed: results.length, battlesNew };
}
