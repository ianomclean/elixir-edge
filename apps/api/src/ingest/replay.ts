// Replay (research.md R6, FR-010): re-validates kept responses with the current schema and stores
// them through the same idempotent path as a live fetch. With raw-store.ts, the only reader of
// raw and quarantined responses (test/architecture/raw-access.test.ts). Bodies are never logged.
import type { z } from "zod";
import { storeBattleLog } from "../battles/store";
import { validateRaw } from "./client";
import { gunzip, keepRaw, type BlobValue, type Endpoint } from "./raw-store";
import { BattleLogSchema, type BattleLog } from "./schemas";

export interface ReplaySchemas {
  battlelog?: z.ZodType<BattleLog>;
}

export interface ReplayDeps {
  key: CryptoKey;
  ownerTag: string;
  now: () => Date;
  schemas: ReplaySchemas;
}

export interface ReplayResult {
  source: "quarantine";
  endpoint: Endpoint;
  /** False when the response is still invalid; it stays pending until it expires. */
  replayed: boolean;
  battlesNew: number;
}

interface QuarantinedRow {
  id: number;
  endpoint: Endpoint;
  tag: string;
  fetched_at: string;
  body: BlobValue;
}

/**
 * Re-validates and stores a kept response. Returns the new-battle count, or null if it is
 * still invalid. Only the battle log can be replayed for now.
 */
async function storeResponse(
  db: D1Database,
  deps: ReplayDeps,
  endpoint: Endpoint,
  raw: string,
): Promise<{ battlesNew: number } | null> {
  if (endpoint !== "battlelog") return null;
  const result = validateRaw(deps.schemas.battlelog ?? BattleLogSchema, raw);
  if (!result.ok) return null;
  const storedAt = deps.now().toISOString();
  const counts = await storeBattleLog(db, deps.key, deps.ownerTag, result.data, storedAt);
  return { battlesNew: counts.new };
}

/** Retries the oldest pending quarantined response (one per run). Null when none is pending. */
export async function replayQuarantine(
  db: D1Database,
  deps: ReplayDeps,
): Promise<ReplayResult | null> {
  const row = await db
    .prepare(
      `SELECT id, endpoint, tag, fetched_at, body FROM quarantined_response
       WHERE status = 'pending' ORDER BY fetched_at, id LIMIT 1`,
    )
    .first<QuarantinedRow>();
  if (!row) return null;
  const raw = await gunzip(row.body);
  const stored = await storeResponse(db, deps, row.endpoint, raw);
  if (!stored) {
    return { source: "quarantine", endpoint: row.endpoint, replayed: false, battlesNew: 0 };
  }
  await keepRaw(db, { endpoint: row.endpoint, tag: row.tag, fetchedAt: row.fetched_at, raw });
  await db
    .prepare("UPDATE quarantined_response SET status = 'replayed', replayed_at = ? WHERE id = ?")
    .bind(deps.now().toISOString(), row.id)
    .run();
  return { source: "quarantine", endpoint: row.endpoint, replayed: true, ...stored };
}
