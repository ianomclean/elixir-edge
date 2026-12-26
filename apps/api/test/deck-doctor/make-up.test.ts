import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeckViewSchema, OverviewSchema } from "../../src/deck-doctor/contract";
import { runTopDeckBatch, runTopDeckFinish } from "../../src/ingest/top-deck-sample";
import { mockAccessCerts } from "../support/access";
import { routeApi } from "../support/f2";
import { clearTodayTables } from "../support/f3";
import { getDoctor, storeDoctorBattles } from "../support/f4";
import { captureLogs, syncEnv } from "../support/sync";
import { clearTopDecks, logOf, players } from "../support/top-decks";

// The fixture's sampled deck: Hog Rider, 2.625 elixir on average.
const HOG_DECK = [26000021, 26000014, 26000010, 26000030, 26000038, 27000000, 28000000, 28000011];

beforeEach(async () => {
  await clearTodayTables();
  await clearTopDecks();
  mockAccessCerts();
  captureLogs();
  await env.DB.prepare(
    `INSERT INTO card (id, name, elixir_cost)
     SELECT value, 'Card ' || value, 3 FROM json_each(?)`,
  )
    .bind(JSON.stringify(HOG_DECK))
    .run();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const view = async () => {
  const { decks } = OverviewSchema.parse(await getDoctor(""));
  return DeckViewSchema.parse(await getDoctor(`/decks/${decks[0]?.deck ?? ""}`));
};

/** Runs the job over the recorded log for `n` players, today. */
async function sample(n: number, finish = true) {
  const scheduledTime = new Date(Date.now() - 3_600_000).toISOString();
  const tags = players(n);
  const { api } = routeApi(tags.map((tag) => [new RegExp(tag), [logOf(tag)]]));
  await runTopDeckBatch(
    syncEnv(),
    { kind: "top-deck-batch", scheduledTime, batch: 1, tags },
    { api },
  );
  if (!finish) return;
  await runTopDeckFinish(syncEnv(), {
    kind: "top-deck-finish",
    scheduledTime,
    batches: 1,
    players: n,
  });
}

describe("a deck's make-up, over stored data", () => {
  it("US4 AS5: shows its average beside the job's, with the number of decks (FR-018, FR-021)", async () => {
    await storeDoctorBattles([{ own: HOG_DECK }, { own: HOG_DECK }]);
    await sample(4);
    expect((await view()).elixir).toMatchObject({
      average: 3,
      battles: 2,
      sample: { outOfDate: false },
      topPlayers: [{ card: { id: 26000021 }, decks: 4, average: 2.625 }],
    });
  });

  it("never shows a sample that isn't complete (FR-021)", async () => {
    await storeDoctorBattles([{ own: HOG_DECK }]);
    await sample(4, false);
    expect((await view()).elixir).toMatchObject({
      sample: null,
      topPlayers: [{ card: { id: 26000021 }, decks: 0 }],
    });
  });

  it("shows a sample in which no win condition was found", async () => {
    await storeDoctorBattles([{ own: HOG_DECK }]);
    await env.DB.prepare(
      "INSERT INTO top_deck_sample VALUES ('2026-01-01T07:15:00.000Z', 0, 9)",
    ).run();
    expect((await view()).elixir).toMatchObject({
      sample: { sampledAt: "2026-01-01T07:15:00.000Z", outOfDate: true },
      topPlayers: [{ decks: 0 }],
    });
  });

  it("shows the checklist from the first battle (FR-006, FR-010)", async () => {
    await storeDoctorBattles([{ own: HOG_DECK }]);
    const { coverage } = await view();
    expect(coverage).toMatchObject({ battles: 1, unclassified: [] });
    expect(coverage.items.map((i) => [i.item, i.status])).toEqual([
      ["hitsAir", "met"],
      ["smallSpell", "met"],
      ["secondSpell", "met"],
      ["winCondition", "met"],
      ["tankKiller", "gap"],
      ["building", "met"],
    ]);
  });
});
