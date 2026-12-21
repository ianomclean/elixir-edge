// Stores battles once each (FR-005, FR-006, data-model.md "Write rule"): one D1 batch of
// INSERT … ON CONFLICT DO NOTHING per run. An existing battle, including one whose other players'
// tags were deleted, is left exactly as it is, so overlapping logs, concurrent runs and replays
// never duplicate or change a battle.
import type { Battle } from "../ingest/schemas";
import { computeBattleId } from "./battle-id";
import {
  normaliseBattle,
  normaliseForMember,
  type BattleFields,
  type NormalisedBattle,
  type PlayerFields,
} from "./normalise";

export interface StoredBattle {
  battle: BattleFields & { battleId: string; storedAt: string };
  players: (PlayerFields & { battleId: string })[];
}

/** Adds the keyed battle ID and the time it is first stored. */
export async function identifyBattle(
  key: CryptoKey,
  normalised: NormalisedBattle,
  storedAt: string,
): Promise<StoredBattle> {
  const battleId = await computeBattleId(key, normalised.apiBattleTime, normalised.tags);
  return {
    battle: { ...normalised.battle, battleId, storedAt },
    players: normalised.players.map((p) => ({ ...p, battleId })),
  };
}

const INSERT_BATTLE = `INSERT INTO battle (battle_id, battle_time, stored_at, type, game_mode_id,
    game_mode_name, mode_class, owner_crowns, opponent_crowns, result)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (battle_id) DO NOTHING`;

const INSERT_PLAYER = `INSERT INTO battle_player (battle_id, role, position, tag,
    starting_trophies, trophy_change, cards)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT DO NOTHING`;

/** Stores the battles; returns how many were given and how many were new. */
export async function storeBattles(
  db: D1Database,
  battles: readonly StoredBattle[],
): Promise<{ fetched: number; new: number }> {
  if (battles.length === 0) return { fetched: 0, new: 0 };
  const statements: D1PreparedStatement[] = [];
  const battleIndexes: number[] = [];
  for (const { battle: b, players } of battles) {
    battleIndexes.push(statements.length);
    statements.push(
      db
        .prepare(INSERT_BATTLE)
        .bind(
          b.battleId,
          b.battleTime,
          b.storedAt,
          b.type,
          b.gameModeId,
          b.gameModeName,
          b.modeClass,
          b.ownerCrowns,
          b.opponentCrowns,
          b.result,
        ),
    );
    for (const p of players) {
      statements.push(
        db
          .prepare(INSERT_PLAYER)
          .bind(
            p.battleId,
            p.role,
            p.position,
            p.tag,
            p.startingTrophies,
            p.trophyChange,
            JSON.stringify(p.cards),
          ),
      );
    }
  }
  const results = await db.batch(statements);
  const added = battleIndexes.filter((i) => (results[i]?.meta.changes ?? 0) > 0).length;
  return { fetched: battles.length, new: added };
}

/** Normalises, identifies and stores a validated battle log (the job's and replay's one path). */
export async function storeBattleLog(
  db: D1Database,
  key: CryptoKey,
  ownerTag: string,
  log: readonly Battle[],
  storedAt: string,
): Promise<{ fetched: number; new: number }> {
  const battles = await Promise.all(
    log.map((b) => identifyBattle(key, normaliseBattle(b, ownerTag), storedAt)),
  );
  return storeBattles(db, battles);
}

/**
 * F2: stores a validated battle log of a clan member (FR-011). A battle with the owner is stored
 * exactly as F1 would; any other from the member's point of view. Same battle ID either way.
 */
export async function storeMemberBattleLog(
  db: D1Database,
  key: CryptoKey,
  ownerTag: string,
  memberTag: string,
  log: readonly Battle[],
  storedAt: string,
): Promise<{ fetched: number; new: number }> {
  const battles = await Promise.all(
    log.map((b) => identifyBattle(key, normaliseForMember(b, ownerTag, memberTag), storedAt)),
  );
  return storeBattles(db, battles);
}
