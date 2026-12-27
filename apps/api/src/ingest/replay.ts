// Replay (research.md R6, FR-010): re-validates kept responses with the current schema and stores
// them through the same idempotent paths as a live fetch, so replay never duplicates. With
// raw-store.ts, the only reader of raw and quarantined responses
// (test/architecture/raw-access.test.ts). Bodies are never logged.
import type { z } from "zod";
import { storeBattleLog, storeMemberBattleLog } from "../battles/store";
import { storeCards } from "./card-list-sync";
import { storeRanking } from "./clan-ranking-sync";
import { applyPlan, storeClanSnapshot } from "./clan-sync";
import { normaliseTag, validateRaw } from "./client";
import { replaySnapshots } from "./membership";
import { normaliseProfile, storeSnapshot } from "./profile";
import { gunzip, keepRaw, PARSER_VERSION, type BlobValue, type Endpoint } from "./raw-store";
import { normaliseRaceLog, storeFinishedRaces } from "./race-log-sync";
import { noRaceRows, normaliseRace, storeRaceSnapshot } from "./river-race";
import {
  BattleLogSchema,
  CardsSchema,
  ClanMembersSchema,
  ClanRankingsSchema,
  ClanSchema,
  CurrentRiverRaceSchema,
  PathOfLegendPlayersSchema,
  PlayerSchema,
  RiverRaceLogSchema,
  type BattleLog,
  type Player,
} from "./schemas";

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
  const none = { battlesNew: 0 };
  switch (row.endpoint) {
    case "player": {
      const result = validateRaw(deps.schemas.player ?? PlayerSchema, raw);
      if (!result.ok) return null;
      await storeSnapshot(db, normaliseProfile(result.data, row.fetched_at));
      return none;
    }
    case "battlelog": {
      const result = validateRaw(deps.schemas.battlelog ?? BattleLogSchema, raw);
      if (!result.ok) return null;
      // F1's path for the owner's log; F2's for a clanmate's (the row's tag is whose log it is).
      const counts =
        normaliseTag(row.tag) === normaliseTag(deps.ownerTag)
          ? await storeBattleLog(db, deps.key, deps.ownerTag, result.data, row.fetched_at)
          : await storeMemberBattleLog(
              db,
              deps.key,
              deps.ownerTag,
              row.tag,
              result.data,
              row.fetched_at,
            );
      return { battlesNew: counts.new };
    }
    case "clan": {
      const result = validateRaw(ClanSchema, raw);
      if (!result.ok) return null;
      await storeClanSnapshot(db, row.tag, result.data, row.fetched_at);
      return none;
    }
    case "members": {
      const result = validateRaw(ClanMembersSchema, raw);
      if (!result.ok) return null;
      const { results } = await db.prepare("SELECT tag FROM clan_member").all<{ tag: string }>();
      const known = new Set(results.map((r) => r.tag));
      const snapshots = replaySnapshots(result.data.items, row.fetched_at, known, deps.ownerTag);
      await applyPlan(db, {
        accepted: true,
        joins: [],
        renames: [],
        leaves: [],
        rejoins: [],
        snapshots,
      });
      return none;
    }
    case "currentriverrace": {
      const result = validateRaw(CurrentRiverRaceSchema, raw);
      if (!result.ok) return null;
      await storeRaceSnapshot(
        db,
        result.data.state === "notInWar"
          ? noRaceRows(row.tag, row.fetched_at)
          : normaliseRace(result.data, row.tag, row.fetched_at),
      );
      return none;
    }
    case "riverracelog": {
      const result = validateRaw(RiverRaceLogSchema, raw);
      if (!result.ok) return null;
      await storeFinishedRaces(db, normaliseRaceLog(result.data, row.tag));
      return none;
    }
    case "cards": {
      const result = validateRaw(CardsSchema, raw);
      if (!result.ok) return null;
      await storeCards(db, result.data, "keep");
      return none;
    }
    case "clanrankings": {
      const result = validateRaw(ClanRankingsSchema, raw);
      if (!result.ok) return null;
      await storeRanking(db, row.tag, result.data, row.fetched_at, deps.now());
      return none;
    }
    // F4 (specs/004-deck-doctor research.md R7): validated only. Their sample is over, a newer one
    // may be stored, and a top player's battles are never stored (FR-020, FR-024).
    case "polplayers":
      return validateRaw(PathOfLegendPlayersSchema, raw).ok ? none : null;
    case "toplog":
      return validateRaw(BattleLogSchema, raw).ok ? none : null;
  }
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
