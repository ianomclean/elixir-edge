import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TopDeckBatchMessage } from "../../src/env";
import {
  runTopDeckBatch,
  runTopDeckFinish,
  runTopDeckSample,
} from "../../src/ingest/top-deck-sample";
import globalText from "../fixtures/pathoflegend-global.json?raw";
import ukText from "../fixtures/pathoflegend-uk.json?raw";
import { routeApi } from "../support/f2";
import {
  captureLogs,
  clearSyncTables,
  count,
  syncEnv,
  syncRuns,
  type Reply,
} from "../support/sync";
import {
  clearTopDecks,
  logOf,
  players,
  queueEnv,
  rankingOf,
  SAMPLED_AT,
  sampleRows,
} from "../support/top-decks";

const HOG = 26000021;
const UK = /\/locations\/57000248\/pathoflegend\/players$/;
const GLOBAL = /\/locations\/global\/pathoflegend\/players$/;
const NOW = () => new Date("2026-12-10T07:16:00.000Z");
const EARLIER = "2026-12-09T07:15:00.000Z";
const LATER = "2026-12-11T07:15:00.000Z";

let logs: ReturnType<typeof captureLogs>;
beforeEach(async () => {
  await clearSyncTables();
  await clearTopDecks();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

function sample(uk: Reply, global: Reply) {
  const { api, calls } = routeApi(
    [
      [UK, [uk]],
      [GLOBAL, [global]],
    ],
    NOW,
  );
  const { env: jobEnv, sent } = queueEnv();
  const message = { kind: "top-deck-sample", scheduledTime: SAMPLED_AT } as const;
  return { calls, sent, result: runTopDeckSample(jobEnv, message, { api, now: NOW }) };
}

/** Runs a batch in which each player's log is their own, or the given reply. */
function batch(n: number, tags: string[], replies: Record<string, Reply> = {}, at = SAMPLED_AT) {
  const { api, calls } = routeApi(
    tags.map((tag) => [new RegExp(`${tag}/battlelog$`), [replies[tag] ?? logOf(tag)]]),
    NOW,
  );
  const message: TopDeckBatchMessage = {
    kind: "top-deck-batch",
    scheduledTime: at,
    batch: n,
    tags,
  };
  return { calls, result: runTopDeckBatch(syncEnv(), message, { api, now: NOW }) };
}

const finish = (batches: number, read: number, at = SAMPLED_AT) =>
  runTopDeckFinish(
    syncEnv(),
    { kind: "top-deck-finish", scheduledTime: at, batches, players: read },
    { now: NOW },
  );

const noPlayerStored = async () => {
  const { samples, counts } = await sampleRows();
  expect(JSON.stringify([samples, counts])).not.toMatch(/#|Test Player/);
  expect(await count("battle")).toBe(0);
  expect(await count("battle_player")).toBe(0);
};

describe("runTopDeckSample (FR-018)", () => {
  it("reads both rankings, sends each player once and then the finish", async () => {
    const { calls, sent, result } = sample(ukText, globalText);
    expect(await result).toMatchObject({ outcome: "success", players: 5 });
    expect(calls).toEqual([
      "/v1/locations/57000248/pathoflegend/players",
      "/v1/locations/global/pathoflegend/players",
    ]);
    expect(sent).toEqual([
      {
        message: {
          kind: "top-deck-batch",
          scheduledTime: SAMPLED_AT,
          batch: 1,
          tags: ["#PQL0008Q", "#PQL0008R", "#PQL0008J", "#PQL0008C", "#PQL0008U"],
        },
        delaySeconds: 0,
      },
      {
        message: { kind: "top-deck-finish", scheduledTime: SAMPLED_AT, batches: 1, players: 5 },
        delaySeconds: 600,
      },
    ]);
    expect(await count("raw_response", "endpoint = 'polplayers' AND tag = '-'")).toBe(2);
  });

  it("takes the first 50 and the first 100, at most 10 to a batch, 2 minutes apart (SC-008)", async () => {
    // The game may send more than it is asked for.
    const { sent, result } = sample(rankingOf(players(60)), rankingOf(players(120, 70)));
    expect(await result).toMatchObject({ players: 150 });
    const batches = sent.slice(0, -1);
    expect(batches).toHaveLength(15);
    expect(batches.map((s) => s.delaySeconds)).toEqual(batches.map((_, i) => i * 120));
    const tags = batches.flatMap(({ message }) => {
      if (message.kind !== "top-deck-batch") throw new Error(message.kind);
      expect(message.tags.length).toBeLessThanOrEqual(10);
      return message.tags;
    });
    expect(tags).toEqual([...players(50), ...players(100, 70)]);
    expect(sent.at(-1)).toMatchObject({
      message: { kind: "top-deck-finish", batches: 15, players: 150 },
      delaySeconds: 14 * 120 + 600,
    });
  });

  it("deletes what an incomplete sample left, and keeps the complete one (FR-021)", async () => {
    const tags = players(2);
    await batch(1, tags, {}, EARLIER).result;
    await finish(1, 2, EARLIER);
    await batch(1, tags, {}, "2026-12-09T08:00:00.000Z").result;
    await sample(ukText, globalText).result;
    const { samples, counts } = await sampleRows();
    expect(samples).toEqual([{ sampled_at: EARLIER, batch: 0, players_read: 2 }]);
    expect(counts).toHaveLength(1);
  });

  it.each([
    ["an API error", { status: 503, body: "secret" }, "api_error"],
    ["a changed shape", '{"items":[{"tag":"x"}]}', "validation"],
  ])("sends nothing and fails with %s", async (_name, reply, kind) => {
    const { sent, result } = sample(ukText, reply);
    await expect(result).rejects.toMatchObject({ detail: { kind, endpoint: "polplayers" } });
    expect(sent).toEqual([]);
    expect((await syncRuns())[0]).toMatchObject({ kind: "top-deck-sample", outcome: "failed" });
  });

  it("fails when no player is ranked", async () => {
    const { sent, result } = sample(rankingOf([]), rankingOf([]));
    await expect(result).rejects.toMatchObject({ detail: { kind: "incomplete_sample" } });
    expect(sent).toEqual([]);
  });

  it("logs the number of players only (FR-022)", async () => {
    await sample(ukText, globalText).result;
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "top_deck_sample.run", outcome: "success", players: 5 }),
    );
    expect(logs.text()).not.toMatch(/#PQL|Test Player/);
  });
});

describe("runTopDeckBatch (FR-018 to FR-020)", () => {
  it("makes one call a player and stores counts only (SC-007, SC-008)", async () => {
    const tags = players(10);
    const { calls, result } = batch(3, tags);
    expect(await result).toMatchObject({ players: 10, playersRead: 10, decks: 10 });
    expect(calls).toHaveLength(10);
    expect(await sampleRows()).toEqual({
      samples: [{ sampled_at: SAMPLED_AT, batch: 3, players_read: 10 }],
      counts: [
        { sampled_at: SAMPLED_AT, batch: 3, card_id: HOG, decks: 10, average_elixir: 2.625 },
      ],
    });
    expect(await count("raw_response", "endpoint = 'toplog'")).toBe(10);
    await noPlayerStored();
  });

  it("counts a repeated batch once (FR-019)", async () => {
    await batch(1, players(3)).result;
    const once = await sampleRows();
    await batch(1, players(3)).result;
    expect(await sampleRows()).toEqual(once);
  });

  it("reads the other players when one fails, and records the failure", async () => {
    const [a = "", b = "", c = ""] = players(3);
    const { result } = batch(1, [a, b, c], { [a]: { status: 500, body: "secret" }, [b]: "[{}]" });
    await expect(result).rejects.toMatchObject({
      detail: { kind: "api_error", status: 500, endpoint: "toplog" },
    });
    expect((await sampleRows()).samples).toMatchObject([{ players_read: 1 }]);
    expect(await count("quarantined_response", "endpoint = 'toplog'")).toBe(1);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({
        event: "top_deck_batch.run",
        players: 3,
        playersRead: 1,
        decks: 1,
      }),
    );
    expect(logs.text()).not.toMatch(/#PQL|Test Player|secret/);
  });

  it("counts a log with no usable deck as read, adding nothing", async () => {
    const [a = "", b = ""] = players(2);
    expect(await batch(1, [a, b], { [a]: "[]" }).result).toMatchObject({
      playersRead: 2,
      decks: 1,
    });
    expect((await sampleRows()).counts).toMatchObject([{ decks: 1 }]);
  });
});

describe("runTopDeckFinish (FR-019, FR-021)", () => {
  it("adds the batches up, weighted, and keeps only the complete sample", async () => {
    await batch(1, players(2), {}, EARLIER).result;
    await finish(1, 2, EARLIER);
    await batch(1, players(3)).result;
    await batch(2, players(1, 10)).result;
    await env.DB.prepare(
      "UPDATE top_deck_win_condition SET average_elixir = 4.625 WHERE batch = 2",
    ).run();
    expect(await finish(2, 4)).toMatchObject({ outcome: "success", players: 4, playersRead: 4 });
    expect(await sampleRows()).toEqual({
      samples: [{ sampled_at: SAMPLED_AT, batch: 0, players_read: 4 }],
      counts: [
        // (3 × 2.625 + 1 × 4.625) ÷ 4
        { sampled_at: SAMPLED_AT, batch: 0, card_id: HOG, decks: 4, average_elixir: 3.125 },
      ],
    });
  });

  it("is complete at 90% of players", async () => {
    await batch(1, players(9)).result;
    expect(await finish(1, 10)).toMatchObject({ playersRead: 9 });
    expect((await sampleRows()).samples).toMatchObject([{ batch: 0, players_read: 9 }]);
  });

  it("fails below 90%, keeping the last complete sample", async () => {
    await batch(1, players(2), {}, EARLIER).result;
    await finish(1, 2, EARLIER);
    await batch(1, players(8)).result;
    await expect(finish(1, 10)).rejects.toMatchObject({ detail: { kind: "incomplete_sample" } });
    expect((await sampleRows()).samples).toMatchObject([
      { sampled_at: EARLIER, batch: 0 },
      { sampled_at: SAMPLED_AT, batch: 1 },
    ]);
    expect((await syncRuns()).at(-1)).toMatchObject({
      kind: "top-deck-finish",
      outcome: "failed",
      error_cause: '{"kind":"incomplete_sample"}',
    });
  });

  it("does nothing when repeated", async () => {
    await batch(1, players(3)).result;
    await finish(1, 3);
    const once = await sampleRows();
    expect(await finish(1, 3)).toMatchObject({ outcome: "success", playersRead: 3 });
    expect(await sampleRows()).toEqual(once);
  });

  it("never replaces a newer sample with an older one (FR-024)", async () => {
    await batch(1, players(3), {}, LATER).result;
    await finish(1, 3, LATER);
    const newer = await sampleRows();
    await batch(1, players(5)).result;
    await finish(1, 5);
    const { samples } = await sampleRows();
    expect(samples).toContainEqual(newer.samples[0]);
    expect(samples).not.toContainEqual(
      expect.objectContaining({ sampled_at: SAMPLED_AT, batch: 0 }),
    );
  });

  it("leaves a newer sample in progress alone", async () => {
    await batch(1, players(3)).result;
    await batch(1, players(3), {}, LATER).result;
    await finish(1, 3);
    expect((await sampleRows()).samples).toMatchObject([
      { sampled_at: SAMPLED_AT, batch: 0 },
      { sampled_at: LATER, batch: 1 },
    ]);
  });
});
