// The daily top-player deck sample (specs/004-deck-doctor FR-018 to FR-022, contracts/top-deck-
// job.md): one run fetches both rankings and sends the players out in batches; each batch reads its
// players' battle logs and stores counts only; the last run adds the batches up. No player's tag,
// name or deck is stored outside raw responses, and none of their battles is stored at all.
import {
  addCounts,
  addPairs,
  battlesFromLog,
  countPairs,
  countWinConditions,
  isCompleteSample,
  type PairCount,
  type SampledDeck,
  type WinConditionCount,
} from "../deck-doctor/top-decks";
import type {
  Env,
  JobMessage,
  TopDeckBatchMessage,
  TopDeckFinishMessage,
  TopDeckSampleMessage,
} from "../env";
import { UK_LOCATION_ID } from "./clan-ranking-sync";
import { normaliseTag, type GameApiClient } from "./client";
import { keepRaw, NO_TAG } from "./raw-store";
import { fetchStep, prepareApi, runSyncJob, type F2Deps, type JobRun } from "./sync-run";

export type TopDeckEnv = Pick<
  Env,
  "DB" | "JOBS" | "CR_API_MODE" | "CR_API_BASE_URL" | "CR_API_KEY"
>;

/** The rankings sampled: how many players from the top of each (FR-018). */
const RANKINGS = [
  { location: UK_LOCATION_ID, players: 50 },
  { location: "global", players: 100 },
] as const;

/** Everything a sample stores. One list, so that every place that replaces or deletes has them all. */
const TABLES = ["top_deck_pair", "top_deck_win_condition", "top_deck_sample"];

/** Players per batch: one game API call each (FR-018). */
export const TOP_DECK_BATCH_SIZE = 10;
/** Between batches, so each lands in its own consumer invocation. */
export const TOP_DECK_STAGGER_SECONDS = 120;
/** After the last batch, so its run has ended. */
export const TOP_DECK_FINISH_SECONDS = 600;

/** The ranked players' tags, each once, or null when a ranking could not be read. */
async function rankedPlayers(
  run: JobRun<{ players: number | null }>,
  api: GameApiClient,
): Promise<string[] | null> {
  const endpoint = "polplayers";
  const tags = new Set<string>();
  for (const { location, players } of RANKINGS) {
    const result = await fetchStep(run, endpoint, NO_TAG, () =>
      api.fetchPathOfLegendPlayers(location, players),
    );
    if (!result) return null;
    const { data, fetchedAt, raw } = result;
    for (const { tag } of data.items.slice(0, players)) tags.add(normaliseTag(tag));
    await keepRaw(run.db, { endpoint, tag: NO_TAG, fetchedAt, raw });
  }
  return [...tags];
}

/** Starts a sample: both rankings, then a message for each batch and one to finish. */
export async function runTopDeckSample(
  env: TopDeckEnv,
  { scheduledTime }: TopDeckSampleMessage,
  deps: F2Deps = {},
) {
  const ready = prepareApi(env, deps);
  const summary: { players: number | null } = { players: null };
  return runSyncJob(
    env.DB,
    {
      kind: "top-deck-sample",
      scheduledTime,
      now: deps.now ?? (() => new Date()),
      summary,
      ...("kind" in ready ? { prepareFailure: ready } : {}),
    },
    async (run) => {
      if ("kind" in ready) return;
      // What an earlier sample that never completed left behind (FR-021).
      await run.db.batch(
        TABLES.map((table) => run.db.prepare(`DELETE FROM ${table} WHERE batch > 0`)),
      );
      const tags = await rankedPlayers(run, ready.api);
      if (!tags) return;
      summary.players = tags.length;
      if (tags.length === 0) {
        run.fail({ kind: "incomplete_sample" });
        return;
      }
      const batches = Math.ceil(tags.length / TOP_DECK_BATCH_SIZE);
      const send = (message: JobMessage, delaySeconds: number) =>
        env.JOBS.send(message, { delaySeconds });
      for (let i = 0; i < batches; i++) {
        const own = tags.slice(i * TOP_DECK_BATCH_SIZE, (i + 1) * TOP_DECK_BATCH_SIZE);
        await send(
          { kind: "top-deck-batch", scheduledTime, batch: i + 1, tags: own },
          i * TOP_DECK_STAGGER_SECONDS,
        );
      }
      await send(
        { kind: "top-deck-finish", scheduledTime, batches, players: tags.length },
        (batches - 1) * TOP_DECK_STAGGER_SECONDS + TOP_DECK_FINISH_SECONDS,
      );
    },
  );
}

/** The statements that write one batch's figures, or the complete sample's as batch 0. */
function insertFigures(
  db: D1Database,
  sampledAt: string,
  batch: number,
  playersRead: number,
  counts: WinConditionCount[],
  pairs: PairCount[],
): D1PreparedStatement[] {
  return [
    db
      .prepare("INSERT INTO top_deck_sample (sampled_at, batch, players_read) VALUES (?, ?, ?)")
      .bind(sampledAt, batch, playersRead),
    db
      .prepare(
        `INSERT INTO top_deck_win_condition (sampled_at, batch, card_id, decks, average_elixir)
         SELECT ?, ?, json_extract(value, '$.cardId'), json_extract(value, '$.decks'),
           json_extract(value, '$.averageElixir') FROM json_each(?)`,
      )
      .bind(sampledAt, batch, JSON.stringify(counts)),
    db
      .prepare(
        `INSERT INTO top_deck_pair (sampled_at, batch, win_condition_id, card_id, battles, wins)
         SELECT ?, ?, json_extract(value, '$.winConditionId'), json_extract(value, '$.cardId'),
           json_extract(value, '$.battles'), json_extract(value, '$.wins') FROM json_each(?)`,
      )
      .bind(sampledAt, batch, JSON.stringify(pairs)),
  ];
}

/** Reads one batch of players' logs, and stores what their decks add up to. */
export async function runTopDeckBatch(
  env: TopDeckEnv,
  { scheduledTime, batch, tags }: TopDeckBatchMessage,
  deps: F2Deps = {},
) {
  const ready = prepareApi(env, deps);
  const summary = { players: tags.length, playersRead: 0, decks: 0 };
  return runSyncJob(
    env.DB,
    {
      kind: "top-deck-batch",
      scheduledTime,
      now: deps.now ?? (() => new Date()),
      summary,
      ...("kind" in ready ? { prepareFailure: ready } : {}),
    },
    async (run) => {
      if ("kind" in ready) return;
      const { api } = ready;
      const endpoint = "toplog";
      const decks: SampledDeck[] = [];
      const pairs: PairCount[] = [];
      for (const tag of tags) {
        // One player's failure never stops the others; the run then fails.
        const result = await fetchStep(run, endpoint, tag, () => api.fetchTopPlayerLog(tag));
        if (!result) continue;
        await keepRaw(run.db, { endpoint, tag, fetchedAt: result.fetchedAt, raw: result.raw });
        summary.playersRead += 1;
        const battles = battlesFromLog(result.data, tag);
        // The deck of the player's latest battle; the pairs count every battle.
        const [latest] = battles;
        if (latest) decks.push(latest.deck);
        pairs.push(...countPairs(battles));
      }
      summary.decks = decks.length;
      // Replaces its own figures, so a repeated batch is counted once (FR-019).
      const own = "WHERE sampled_at = ? AND batch = ?";
      await run.db.batch([
        ...TABLES.map((table) =>
          run.db.prepare(`DELETE FROM ${table} ${own}`).bind(scheduledTime, batch),
        ),
        ...insertFigures(
          run.db,
          scheduledTime,
          batch,
          summary.playersRead,
          countWinConditions(decks),
          addPairs(pairs),
        ),
      ]);
    },
  );
}

/** Adds the batches up. With 90% of the players read, the sum replaces the last sample (FR-021). */
export async function runTopDeckFinish(
  env: Pick<Env, "DB">,
  { scheduledTime, batches, players }: TopDeckFinishMessage,
  deps: Pick<F2Deps, "now"> = {},
) {
  const summary = { players, playersRead: 0 };
  return runSyncJob(
    env.DB,
    {
      kind: "top-deck-finish",
      scheduledTime,
      now: deps.now ?? (() => new Date()),
      summary,
    },
    async (run) => {
      const { db } = run;
      const shown = await db
        .prepare("SELECT sampled_at, players_read AS read FROM top_deck_sample WHERE batch = 0")
        .first<{ sampled_at: string; read: number }>();
      // This sample is already complete, or a newer one is: nothing to do.
      if (shown && shown.sampled_at >= scheduledTime) {
        if (shown.sampled_at === scheduledTime) summary.playersRead = shown.read;
        return;
      }
      const own = "WHERE sampled_at = ? AND batch BETWEEN 1 AND ?";
      const total = await db
        .prepare(`SELECT coalesce(sum(players_read), 0) AS read FROM top_deck_sample ${own}`)
        .bind(scheduledTime, batches)
        .first<{ read: number }>();
      summary.playersRead = total?.read ?? 0;
      if (!isCompleteSample(summary.playersRead, players)) {
        run.fail({ kind: "incomplete_sample" });
        return;
      }
      const { results } = await db
        .prepare(
          `SELECT card_id AS cardId, decks, average_elixir AS averageElixir
           FROM top_deck_win_condition ${own}`,
        )
        .bind(scheduledTime, batches)
        .all<WinConditionCount>();
      const { results: pairs } = await db
        .prepare(
          `SELECT win_condition_id AS winConditionId, card_id AS cardId, battles, wins
           FROM top_deck_pair ${own}`,
        )
        .bind(scheduledTime, batches)
        .all<PairCount>();
      // One transaction, so the screen never sees two samples or none.
      await db.batch([
        ...TABLES.map((table) =>
          db.prepare(`DELETE FROM ${table} WHERE sampled_at <= ?`).bind(scheduledTime),
        ),
        ...insertFigures(
          db,
          scheduledTime,
          0,
          summary.playersRead,
          addCounts(results),
          addPairs(pairs),
        ),
      ]);
    },
  );
}
