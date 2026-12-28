import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runTopDeckBatch, runTopDeckFinish } from "../../src/ingest/top-deck-sample";
import { routeApi } from "../support/f2";
import { captureLogs, clearSyncTables, syncEnv, type Reply } from "../support/sync";
import { clearTopDecks, logOf, pairRows, players, SAMPLED_AT } from "../support/top-decks";

// Battles and wins per win condition and card in the daily sample (specs/006-deck-doctor-v2 FR-038). The
// recorded log has two Path of Legends battles, both won: a Hog Rider deck, and one with two win
// conditions.
const [HOG, MUSKETEER, BALLOON, LAVA] = [26000021, 26000014, 26000006, 26000029];
const PAIRS_A_LOG = 7 + 2 * 7;
const NOW = () => new Date("2026-12-10T07:16:00.000Z");
const EARLIER = "2026-12-09T07:15:00.000Z";

beforeEach(async () => {
  await clearSyncTables();
  await clearTopDecks();
  captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function batch(
  n: number,
  tags: string[],
  replies: Record<string, Reply> = {},
  at = SAMPLED_AT,
) {
  const { api, calls } = routeApi(
    tags.map((tag) => [new RegExp(`${tag}/battlelog$`), [replies[tag] ?? logOf(tag)]]),
    NOW,
  );
  const message = { kind: "top-deck-batch", scheduledTime: at, batch: n, tags } as const;
  await runTopDeckBatch(syncEnv(), message, { api, now: NOW }).catch(() => undefined);
  return calls;
}
const finish = (batches: number, read: number, at = SAMPLED_AT) =>
  runTopDeckFinish(
    syncEnv(),
    { kind: "top-deck-finish", scheduledTime: at, batches, players: read },
    { now: NOW },
  );
const hogMusketeer = `win_condition_id = ${String(HOG)} AND card_id = ${String(MUSKETEER)}`;

describe("the sample's pairs (FR-038)", () => {
  it("counts every Path of Legends battle of the logs, with no more API calls", async () => {
    const calls = await batch(1, players(2));
    expect(calls).toHaveLength(2);
    const rows = await pairRows();
    expect(rows).toHaveLength(PAIRS_A_LOG);
    expect(await pairRows(hogMusketeer)).toEqual([
      { sampled_at: SAMPLED_AT, batch: 1, wc: HOG, card: MUSKETEER, battles: 2, wins: 2 },
    ]);
    expect(new Set(rows.map((r) => r.wc))).toEqual(new Set([HOG, BALLOON, LAVA]));
    expect(JSON.stringify(rows)).not.toMatch(/#|Test Player/);
  });

  it("counts a repeated batch once", async () => {
    await batch(1, players(2));
    await batch(1, players(2));
    expect(await pairRows(hogMusketeer)).toMatchObject([{ battles: 2 }]);
  });

  it("writes a few statements a batch and a finish, however many pairs (research.md R8)", async () => {
    const batches = vi.spyOn(syncEnv().DB, "batch");
    await batch(1, players(10));
    await finish(1, 10);
    // Each replaces 3 tables: 3 deletions and 3 insertions. The rest are raw responses and the runs.
    expect(Math.max(...batches.mock.calls.map(([statements]) => statements.length))).toBe(6);
  });

  it("adds the batches up into the only sample left", async () => {
    await batch(1, players(1), {}, EARLIER);
    await finish(1, 1, EARLIER);
    await batch(1, players(2));
    await batch(2, players(1, 2));
    await finish(2, 3);
    expect(await pairRows(hogMusketeer)).toEqual([
      { sampled_at: SAMPLED_AT, batch: 0, wc: HOG, card: MUSKETEER, battles: 3, wins: 3 },
    ]);
    expect(await pairRows()).toHaveLength(PAIRS_A_LOG);
  });

  it("keeps the last complete sample when this one is incomplete", async () => {
    await batch(1, players(1), {}, EARLIER);
    await finish(1, 1, EARLIER);
    const tags = players(2);
    await batch(1, tags, { [tags[0] ?? ""]: { status: 503, body: "" } });
    await expect(finish(1, 2)).rejects.toThrow();
    expect(await pairRows(`batch = 0 AND ${hogMusketeer}`)).toMatchObject([
      { sampled_at: EARLIER },
    ]);
  });
});
