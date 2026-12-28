import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  real,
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
    /** `member`: the clan member whose log a battle without the owner was first stored from (F2). */
    role: text("role", { enum: ["owner", "member", "teammate", "opponent"] }).notNull(),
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
    index("battle_player_tag_idx")
      .on(t.tag)
      .where(sql`${t.tag} IS NOT NULL`),
    check(
      "battle_player_role_check",
      sql`${t.role} IN ('owner', 'member', 'teammate', 'opponent')`,
    ),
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

/** Endpoints whose responses are kept raw or quarantined (F1, F2's four and F3's two). */
export const ENDPOINTS = [
  "battlelog",
  "player",
  "clan",
  "members",
  "currentriverrace",
  "riverracelog",
  "clanrankings",
  "cards",
  // F4: a top-player ranking, and a sampled top player's battle log. Never named "battlelog", whose
  // replay stores battles (specs/004-deck-doctor research.md R7).
  "polplayers",
  "toplog",
] as const;
const endpointCheck = sql.raw(ENDPOINTS.map((e) => `'${e}'`).join(", "));

/** Raw responses that were stored from, gzip; kept 30 days and read only by replay (FR-009). */
export const rawResponse = sqliteTable(
  "raw_response",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    endpoint: text("endpoint", { enum: ENDPOINTS }).notNull(),
    tag: text("tag").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    sha256: text("sha256").notNull(),
    body: blob("body", { mode: "buffer" }).notNull(),
    parserVersion: integer("parser_version").notNull(),
  },
  (t) => [
    index("raw_response_endpoint_tag_fetched_idx").on(t.endpoint, t.tag, t.fetchedAt),
    check("raw_response_endpoint_check", sql`${t.endpoint} IN (${endpointCheck})`),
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
    endpoint: text("endpoint", { enum: ENDPOINTS }).notNull(),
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
    check("quarantined_response_endpoint_check", sql`${t.endpoint} IN (${endpointCheck})`),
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
    /** F2 clan sync: members in the accepted list, joined and left this run. */
    membersListed: integer("members_listed"),
    membersJoined: integer("members_joined"),
    membersLeft: integer("members_left"),
    /** JSON: { kind, status?, endpoint?, issueCount? }; never a body, URL, key or tag. */
    errorCause: text("error_cause"),
  },
  (t) => [
    index("sync_run_started_at_idx").on(t.startedAt),
    check("sync_run_outcome_check", sql`${t.outcome} IN ('running', 'success', 'failed')`),
  ],
);

// F2: clan and river race sync (specs/002-clan-river-race-sync/data-model.md). A player's name is
// stored only in clan_member.

/** The synced clan at a point in time; append-only (FR-003). */
export const clanSnapshot = sqliteTable(
  "clan_snapshot",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    clanTag: text("clan_tag").notNull(),
    takenAt: text("taken_at").notNull(),
    name: text("name").notNull(),
    clanScore: integer("clan_score").notNull(),
    clanWarTrophies: integer("clan_war_trophies").notNull(),
    memberCount: integer("member_count").notNull(),
  },
  (t) => [uniqueIndex("clan_snapshot_tag_taken_at_unique").on(t.clanTag, t.takenAt)],
);

/** One row per player who is or was a member; deleted 90 days after left_at (FR-004, FR-014). */
export const clanMember = sqliteTable(
  "clan_member",
  {
    tag: text("tag").primaryKey(),
    name: text("name").notNull(),
    firstSeenAt: text("first_seen_at").notNull(),
    /** NULL while a member. */
    leftAt: text("left_at"),
  },
  (t) => [index("clan_member_left_at_idx").on(t.leftAt)],
);

/** A member at a point in time; append-only, deleted with the member (FR-004). */
export const memberSnapshot = sqliteTable(
  "member_snapshot",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tag: text("tag").notNull(),
    takenAt: text("taken_at").notNull(),
    role: text("role").notNull(),
    trophies: integer("trophies").notNull(),
    donations: integer("donations").notNull(),
    lastSeen: text("last_seen").notNull(),
  },
  (t) => [uniqueIndex("member_snapshot_tag_taken_at_unique").on(t.tag, t.takenAt)],
);

/** The current river race at a point in time; append-only (FR-007). */
export const raceSnapshot = sqliteTable(
  "race_snapshot",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    clanTag: text("clan_tag").notNull(),
    takenAt: text("taken_at").notNull(),
    /** API periodType as given, or "none" when the clan is in no race. */
    periodType: text("period_type").notNull(),
    periodIndex: integer("period_index"),
  },
  (t) => [
    uniqueIndex("race_snapshot_tag_taken_at_unique").on(t.clanTag, t.takenAt),
    index("race_snapshot_taken_at_idx").on(t.takenAt),
  ],
);

/** Each clan in a race snapshot: clan-level figures only (FR-008). */
export const raceClan = sqliteTable(
  "race_clan",
  {
    snapshotId: integer("snapshot_id")
      .notNull()
      .references(() => raceSnapshot.id),
    clanTag: text("clan_tag").notNull(),
    name: text("name").notNull(),
    fame: integer("fame").notNull(),
    decksUsedToday: integer("decks_used_today").notNull(),
    finishTime: text("finish_time"),
  },
  (t) => [primaryKey({ columns: [t.snapshotId, t.clanTag] })],
);

/** The synced clan's participants in a race snapshot; no names (FR-007). */
export const raceParticipant = sqliteTable(
  "race_participant",
  {
    snapshotId: integer("snapshot_id")
      .notNull()
      .references(() => raceSnapshot.id),
    tag: text("tag").notNull(),
    fame: integer("fame").notNull(),
    decksUsedToday: integer("decks_used_today").notNull(),
    decksUsed: integer("decks_used").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.snapshotId, t.tag] }),
    index("race_participant_tag_idx").on(t.tag),
  ],
);

/** One finished race from the race log, stored once (FR-009). */
export const finishedRace = sqliteTable(
  "finished_race",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    seasonId: integer("season_id").notNull(),
    sectionIndex: integer("section_index").notNull(),
    finishedAt: text("finished_at").notNull(),
    /** The synced clan's trophy change. */
    trophyChange: integer("trophy_change"),
  },
  (t) => [uniqueIndex("finished_race_season_section_unique").on(t.seasonId, t.sectionIndex)],
);

/** Each clan's finishing figures in a finished race (FR-009). */
export const finishedRaceClan = sqliteTable(
  "finished_race_clan",
  {
    raceId: integer("race_id")
      .notNull()
      .references(() => finishedRace.id),
    rank: integer("rank").notNull(),
    clanTag: text("clan_tag").notNull(),
    name: text("name").notNull(),
    fame: integer("fame").notNull(),
  },
  (t) => [primaryKey({ columns: [t.raceId, t.clanTag] })],
);

// F3: Today screen (specs/003-today-screen/data-model.md). No player's name or tag, and no clan's
// data but the configured clan's.

/** The configured clan's place in the UK clan ranking at one fetch; deleted after 48 hours (FR-015). */
export const clanRanking = sqliteTable(
  "clan_ranking",
  {
    clanTag: text("clan_tag").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    /** NULL when the clan is not listed. */
    rank: integer("rank"),
    clansListed: integer("clans_listed").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clanTag, t.fetchedAt] }),
    check("clan_ranking_rank_check", sql`${t.rank} >= 1`),
    check("clan_ranking_clans_listed_check", sql`${t.clansListed} >= 1`),
  ],
);

/** The game's cards (F3 FR-016, F4 FR-017). Never deleted, so old battles can be named. */
export const card = sqliteTable(
  "card",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    /** Null where the game gives none, as for Mirror. */
    elixirCost: integer("elixir_cost"),
    /**
     * F4b (specs/006-deck-doctor-v2 FR-033): the addresses of the card's own pictures, or null. Only
     * the game API's picture host (src/cards/pictures.ts).
     */
    picture: text("picture"),
    pictureEvolution: text("picture_evolution"),
    pictureHero: text("picture_hero"),
  },
  (t) => [
    check("card_name_check", sql`${t.name} <> ''`),
    check("card_elixir_cost_check", sql`${t.elixirCost} >= 0`),
    check("card_picture_check", sql`${t.picture} LIKE 'https://api-assets.clashroyale.com/%'`),
    check(
      "card_picture_evolution_check",
      sql`${t.pictureEvolution} LIKE 'https://api-assets.clashroyale.com/%'`,
    ),
    check(
      "card_picture_hero_check",
      sql`${t.pictureHero} LIKE 'https://api-assets.clashroyale.com/%'`,
    ),
  ],
);

/**
 * F4 (specs/004-deck-doctor FR-019): how many top players' logs a sample read. Batch 0 is the one
 * complete sample; batches from 1 are of a sample still being collected. No player's tag or deck.
 */
export const topDeckSample = sqliteTable(
  "top_deck_sample",
  {
    sampledAt: text("sampled_at").notNull(),
    batch: integer("batch").notNull(),
    playersRead: integer("players_read").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sampledAt, t.batch] }),
    check("top_deck_sample_batch_check", sql`${t.batch} >= 0`),
    check("top_deck_sample_players_read_check", sql`${t.playersRead} >= 0`),
  ],
);

/** F4: sampled decks using each win condition, and their average elixir (FR-019). */
export const topDeckWinCondition = sqliteTable(
  "top_deck_win_condition",
  {
    sampledAt: text("sampled_at").notNull(),
    batch: integer("batch").notNull(),
    cardId: integer("card_id").notNull(),
    decks: integer("decks").notNull(),
    averageElixir: real("average_elixir").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sampledAt, t.batch, t.cardId] }),
    check("top_deck_win_condition_batch_check", sql`${t.batch} >= 0`),
    check("top_deck_win_condition_decks_check", sql`${t.decks} >= 1`),
    check("top_deck_win_condition_average_elixir_check", sql`${t.averageElixir} > 0`),
  ],
);

/**
 * F4b (specs/006-deck-doctor-v2 FR-038): battles and wins of sampled decks holding a win condition and
 * another card. Batches as in `top_deck_sample`. Card IDs only: no player's tag, name or deck.
 */
export const topDeckPair = sqliteTable(
  "top_deck_pair",
  {
    sampledAt: text("sampled_at").notNull(),
    batch: integer("batch").notNull(),
    winConditionId: integer("win_condition_id").notNull(),
    cardId: integer("card_id").notNull(),
    battles: integer("battles").notNull(),
    /** A draw is a battle but not a win. */
    wins: integer("wins").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sampledAt, t.batch, t.winConditionId, t.cardId] }),
    check("top_deck_pair_batch_check", sql`${t.batch} >= 0`),
    check("top_deck_pair_card_check", sql`${t.cardId} <> ${t.winConditionId}`),
    check("top_deck_pair_battles_check", sql`${t.battles} >= 1`),
    check("top_deck_pair_wins_check", sql`${t.wins} BETWEEN 0 AND ${t.battles}`),
  ],
);

/** The newest official blog post (FR-017): one row, id 1. */
export const headline = sqliteTable(
  "headline",
  {
    id: integer("id").primaryKey(),
    title: text("title").notNull(),
    /** YYYY-MM-DD. */
    publishedOn: text("published_on").notNull(),
    link: text("link").notNull(),
  },
  (t) => [
    check("headline_id_check", sql`${t.id} = 1`),
    check("headline_title_check", sql`length(${t.title}) BETWEEN 1 AND 200`),
  ],
);
