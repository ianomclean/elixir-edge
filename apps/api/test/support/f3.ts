// Helpers for F3 tests: UK ranking lists of any length, and stored owner battles, profile and race
// snapshots. Every tag and name is synthetic. Nothing here calls the real API.
import { env } from "cloudflare:workers";
import { loadToday } from "../../src/today/load";
import { CLAN_TAG, OWNER_TAG } from "./f2";
import { syncEnv } from "./sync";

const TAG_ALPHABET = "0289PYLQGRJCUV";

/** Synthetic tag of ranked clan n (< 2744): #PQLR + three tag characters. */
function rankedClanTag(n: number): string {
  const base = TAG_ALPHABET.length;
  const digits = [Math.floor(n / base ** 2), Math.floor(n / base) % base, n % base];
  return `#PQLR${digits.map((d) => TAG_ALPHABET.charAt(d)).join("")}`;
}

/** A /locations/{id}/rankings/clans body of `listed` clans, with the synced clan at `rank`. */
export function rankingBody(listed: number, rank: number | null): string {
  const items = Array.from({ length: listed }, (_, i) => ({
    tag: i + 1 === rank ? CLAN_TAG : rankedClanTag(i),
    name: `Test Clan ${String(i % 100).padStart(2, "0")}`,
    rank: i + 1,
    previousRank: i + 1,
    location: { id: 57000248, name: "United Kingdom", isCountry: true, countryCode: "GB" },
    clanScore: 200_000 - i,
    members: 50,
    badgeId: 16000043,
  }));
  return JSON.stringify({ items, paging: { cursors: {} } });
}

/** Eight card IDs, the given ones first, filled with IDs nothing else uses. */
export function deck(...cards: number[]): number[] {
  const filler = Array.from({ length: 8 - cards.length }, (_, i) => 99_000_000 + i);
  return [...cards, ...filler];
}

let nextBattle = 0;

export interface StoredBattle {
  time: string;
  result: "win" | "loss" | "draw";
  type?: string;
  /** Default: the owner against one opponent. `null` leaves the owner out (a clanmates' battle). */
  ownerTag?: string | null;
  /** One entry per opponent: their card IDs. */
  opponents?: number[][];
  teammate?: boolean;
  ownerCards?: number[];
  modeClass?: "ladder_pol" | "war" | "other";
  crowns?: [own: number, opponent: number];
  trophyChange?: number;
}

/** Stored cards in battle_player.cards' shape. */
export const storedCards = (ids: number[]) =>
  JSON.stringify(
    ids.map((id, position) => ({
      id,
      level: 14,
      maxLevel: 16,
      evolutionLevel: null,
      slot: null,
      position,
    })),
  );

/** The statements that store one battle, with a made-up battle ID. */
export function battleStatements(battle: StoredBattle): D1PreparedStatement[] {
  nextBattle += 1;
  const id = `f3-${String(nextBattle).padStart(8, "0")}`;
  const ownerTag = battle.ownerTag === undefined ? OWNER_TAG : battle.ownerTag;
  const player = (role: string, position: number, tag: string, cards: number[]) =>
    env.DB.prepare(
      `INSERT INTO battle_player (battle_id, role, position, tag, cards, trophy_change)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(
      id,
      role,
      position,
      tag,
      storedCards(cards),
      role === "owner" ? (battle.trophyChange ?? null) : null,
    );
  const crowns = battle.crowns ?? { win: [1, 0], loss: [0, 1], draw: [0, 0] }[battle.result];
  return [
    env.DB.prepare(
      `INSERT INTO battle (battle_id, battle_time, stored_at, type, game_mode_id, game_mode_name,
         mode_class, owner_crowns, opponent_crowns, result)
       VALUES (?, ?, ?, ?, 72000006, 'Ladder', ?, ?, ?, ?)`,
    ).bind(
      id,
      battle.time,
      battle.time,
      battle.type ?? "PvP",
      battle.modeClass ?? "other",
      ...crowns,
      battle.result,
    ),
    ownerTag === null
      ? player("member", 0, "#PQL00028", deck())
      : player("owner", 0, ownerTag, battle.ownerCards ?? deck()),
    ...(battle.teammate ? [player("teammate", 0, "#PQL00029", deck())] : []),
    ...(battle.opponents ?? [deck()]).map((cards, i) =>
      player("opponent", i, `#PQL0008${TAG_ALPHABET.charAt(i)}`, cards),
    ),
  ];
}

/** Stores battles in batches. */
export async function storeBattles(battles: StoredBattle[]): Promise<void> {
  for (let i = 0; i < battles.length; i += 25) {
    await env.DB.batch(battles.slice(i, i + 25).flatMap(battleStatements));
  }
}

export async function storeProfile(takenAt: string, trophies: number, tag = OWNER_TAG) {
  await env.DB.prepare(
    `INSERT INTO profile_snapshot (player_tag, taken_at, trophies, best_trophies, current_deck, cards)
     VALUES (?, ?, ?, ?, '[]', '[]')`,
  )
    .bind(tag, takenAt, trophies, trophies)
    .run();
}

export interface StoredRace {
  takenAt: string;
  periodType?: string;
  periodIndex?: number | null;
  /** The owner's decks used today; `null` leaves the owner out of the race. */
  decksUsed?: number | null;
  /** The synced clan first. */
  clans?: { fame: number; finishTime?: string | null }[];
  clanTag?: string;
}

/** Stores one race snapshot; period type `none` stores no clans or participants. */
export async function storeRace(race: StoredRace): Promise<void> {
  const clanTag = race.clanTag ?? CLAN_TAG;
  const periodType = race.periodType ?? "warDay";
  const row = await env.DB.prepare(
    `INSERT INTO race_snapshot (clan_tag, taken_at, period_type, period_index)
     VALUES (?, ?, ?, ?) RETURNING id`,
  )
    .bind(clanTag, race.takenAt, periodType, race.periodIndex ?? null)
    .first<{ id: number }>();
  if (!row || periodType === "none") return;
  const decksUsed = race.decksUsed === undefined ? 0 : race.decksUsed;
  await env.DB.batch([
    ...(race.clans ?? [{ fame: 100 }]).map((clan, i) =>
      env.DB.prepare(
        `INSERT INTO race_clan (snapshot_id, clan_tag, name, fame, decks_used_today, finish_time)
         VALUES (?, ?, ?, ?, 0, ?)`,
      ).bind(
        row.id,
        i === 0 ? clanTag : rankedClanTag(i),
        `Test Clan ${String(i).padStart(2, "0")}`,
        clan.fame,
        clan.finishTime ?? null,
      ),
    ),
    ...(decksUsed === null ? [] : [{ tag: OWNER_TAG, used: decksUsed }])
      .concat([{ tag: "#PQL00028", used: 2 }])
      .map(({ tag, used }) =>
        env.DB.prepare(
          `INSERT INTO race_participant (snapshot_id, tag, fame, decks_used_today, decks_used)
           VALUES (?, ?, 0, ?, ?)`,
        ).bind(row.id, tag, used, used),
      ),
  ]);
}

/** Records a finished sync run, as the jobs do. */
export async function storeRun(
  kind: string,
  startedAt: string,
  options: { outcome?: "success" | "failed"; battlesFetched?: number | null } = {},
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO sync_run (kind, scheduled_time, started_at, finished_at, outcome, include_profile, battles_fetched, battles_new)
     VALUES (?1, ?2, ?2, ?2, ?3, 0, ?4, ?4)`,
  )
    .bind(kind, startedAt, options.outcome ?? "success", options.battlesFetched ?? null)
    .run();
}

/** Deletes everything the Today screen reads. */
export async function clearTodayTables(): Promise<void> {
  await env.DB.batch(
    [
      "battle_player",
      "battle",
      "profile_snapshot",
      "race_participant",
      "race_clan",
      "race_snapshot",
      "clan_ranking",
      "card",
      "headline",
      "sync_run",
    ].map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
  );
}

/** The Today screen's panels at `now`, for the synthetic owner and clan. */
export const todayAt = (now: string, db: D1Database = env.DB) =>
  loadToday(syncEnv({ CR_CLAN_TAG: CLAN_TAG, DB: db }), new Date(now));

/** The test database, counting the rows D1 reads for `first` and `all`. */
export function countingDb() {
  let rows = 0;
  const counted = (statement: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, key) {
        if (key === "bind") return (...values: unknown[]) => counted(target.bind(...values));
        if (key !== "all" && key !== "first") return Reflect.get(target, key) as unknown;
        return async () => {
          const result = await target.all();
          rows += result.meta.rows_read;
          return key === "all" ? result : (result.results[0] ?? null);
        };
      },
    });
  const db = new Proxy(env.DB, {
    get(target, key) {
      if (key === "prepare") return (sql: string) => counted(target.prepare(sql));
      return Reflect.get(target, key) as unknown;
    },
  });
  return { db, rowsRead: () => rows };
}
