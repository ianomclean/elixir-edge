import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Times are UTC ISO-8601 strings (YYYY-MM-DDTHH:MM:SS.mmmZ), so string order is time order.

/** Proves the database is reachable and migrated. */
export const health = sqliteTable("health", {
  id: integer("id").primaryKey(),
  checkedAt: text("checked_at").notNull(),
});

/**
 * One row per battle, kept indefinitely (FR-005, FR-007). The battle ID is the keyed HMAC of
 * contracts/battle-id.md and is never updated. Only FR-007's fields: no names, no clans.
 */
export const battle = sqliteTable(
  "battle",
  {
    battleId: text("battle_id").primaryKey(),
    battleTime: text("battle_time").notNull(),
    storedAt: text("stored_at").notNull(),
    type: text("type").notNull(),
    gameModeId: integer("game_mode_id").notNull(),
    gameModeName: text("game_mode_name").notNull(),
    modeClass: text("mode_class", { enum: ["ladder_pol", "war", "other"] }).notNull(),
    ownerCrowns: integer("owner_crowns").notNull(),
    opponentCrowns: integer("opponent_crowns").notNull(),
    result: text("result", { enum: ["win", "loss", "draw"] }).notNull(),
  },
  (t) => [
    index("battle_time_idx").on(t.battleTime),
    index("battle_stored_at_idx").on(t.storedAt),
    check("battle_mode_class_check", sql`${t.modeClass} IN ('ladder_pol', 'war', 'other')`),
    check("battle_result_check", sql`${t.result} IN ('win', 'loss', 'draw')`),
  ],
);

/**
 * One row per player per battle (2 for 1v1, 4 for 2v2). Other players' tags are set to NULL 90
 * days after the battle is stored (FR-017). There are deliberately no name or clan columns.
 */
export const battlePlayer = sqliteTable(
  "battle_player",
  {
    battleId: text("battle_id")
      .notNull()
      .references(() => battle.battleId),
    role: text("role", { enum: ["owner", "teammate", "opponent"] }).notNull(),
    position: integer("position").notNull(),
    tag: text("tag"),
    startingTrophies: integer("starting_trophies"),
    trophyChange: integer("trophy_change"),
    /** JSON: [{ id, level, maxLevel, evolutionLevel, slot, position }]. */
    cards: text("cards").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.battleId, t.role, t.position] }),
    index("battle_player_role_tag_idx")
      .on(t.role, t.tag)
      .where(sql`${t.tag} IS NOT NULL`),
    check("battle_player_role_check", sql`${t.role} IN ('owner', 'teammate', 'opponent')`),
  ],
);

/** The owner's profile at a point in time; append-only (FR-008). */
export const profileSnapshot = sqliteTable(
  "profile_snapshot",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    playerTag: text("player_tag").notNull(),
    takenAt: text("taken_at").notNull(),
    trophies: integer("trophies").notNull(),
    bestTrophies: integer("best_trophies").notNull(),
    polLeagueNumber: integer("pol_league_number"),
    polTrophies: integer("pol_trophies"),
    polRank: integer("pol_rank"),
    /** JSON: the battle_player.cards shape. */
    currentDeck: text("current_deck").notNull(),
    /** JSON: [{ id, level, maxLevel, evolutionLevel }]. */
    cards: text("cards").notNull(),
  },
  (t) => [uniqueIndex("profile_snapshot_tag_taken_at_unique").on(t.playerTag, t.takenAt)],
);

/** Raw responses that were stored from, gzip; kept 30 days and read only by replay (FR-009). */
export const rawResponse = sqliteTable(
  "raw_response",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    endpoint: text("endpoint", { enum: ["battlelog", "player"] }).notNull(),
    tag: text("tag").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    sha256: text("sha256").notNull(),
    body: blob("body", { mode: "buffer" }).notNull(),
    parserVersion: integer("parser_version").notNull(),
  },
  (t) => [
    index("raw_response_endpoint_tag_fetched_idx").on(t.endpoint, t.tag, t.fetchedAt),
    check("raw_response_endpoint_check", sql`${t.endpoint} IN ('battlelog', 'player')`),
  ],
);

/**
 * Responses that failed validation, gzip, at most 1 MB uncompressed; kept 30 days and read only
 * by replay and the owner's export (FR-018, constitution IV).
 */
export const quarantinedResponse = sqliteTable(
  "quarantined_response",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    endpoint: text("endpoint", { enum: ["battlelog", "player"] }).notNull(),
    tag: text("tag").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    /** JSON: [{ path, code }] only, never values or messages. */
    issues: text("issues").notNull(),
    body: blob("body", { mode: "buffer" }).notNull(),
    status: text("status", { enum: ["pending", "replayed"] }).notNull(),
    replayedAt: text("replayed_at"),
  },
  (t) => [
    uniqueIndex("quarantined_response_endpoint_sha_unique").on(t.endpoint, t.sha256),
    index("quarantined_response_fetched_idx").on(t.fetchedAt),
    check("quarantined_response_endpoint_check", sql`${t.endpoint} IN ('battlelog', 'player')`),
    check("quarantined_response_size_check", sql`${t.sizeBytes} <= 1048576`),
    check("quarantined_response_status_check", sql`${t.status} IN ('pending', 'replayed')`),
  ],
);

/** One row per job run, so failures are visible beyond the queue's 24 hours. */
export const syncRun = sqliteTable(
  "sync_run",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind").notNull(),
    scheduledTime: text("scheduled_time").notNull(),
    startedAt: text("started_at"),
    finishedAt: text("finished_at"),
    outcome: text("outcome", { enum: ["running", "success", "failed"] }).notNull(),
    includeProfile: integer("include_profile").notNull(),
    battlesFetched: integer("battles_fetched"),
    battlesNew: integer("battles_new"),
    profileStored: integer("profile_stored"),
    /** JSON: { kind, status?, endpoint?, issueCount? }; never a body, URL, key or tag. */
    errorCause: text("error_cause"),
  },
  (t) => [
    index("sync_run_started_at_idx").on(t.startedAt),
    check("sync_run_outcome_check", sql`${t.outcome} IN ('running', 'success', 'failed')`),
  ],
);
