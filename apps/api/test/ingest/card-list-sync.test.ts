import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importBattleIdKey } from "../../src/battles/battle-id";
import { runCardListSync } from "../../src/ingest/card-list-sync";
import { keepRaw, quarantine } from "../../src/ingest/raw-store";
import { replayQuarantine, replayRaw } from "../../src/ingest/replay";
import cardsFixture from "../fixtures/cards.json";
import cardsText from "../fixtures/cards.json?raw";
import { OWNER_TAG, routeApi } from "../support/f2";
import { clearTodayTables } from "../support/f3";
import {
  captureLogs,
  clearSyncTables,
  count,
  syncEnv,
  syncRuns,
  type Reply,
} from "../support/sync";

const NOW = new Date("2026-12-10T05:15:02.000Z");
const message = { kind: "card-list-sync", scheduledTime: "2026-12-10T05:15:00.000Z" } as const;

const list = (...cards: [number, string][]) =>
  JSON.stringify({ items: cards.map(([id, name]) => ({ id, name, rarity: "common" })) });
const run = (...replies: Reply[]) => {
  const { api, calls } = routeApi([[/\/cards$/, replies]], () => NOW);
  return { calls, result: runCardListSync(syncEnv(), message, { api, now: () => NOW }) };
};
const cards = async () =>
  (await env.DB.prepare("SELECT id, name FROM card ORDER BY id").all()).results;

/** A list of cards with the given costs, or none. */
const costs = (...entries: [id: number, elixirCost?: number][]) =>
  JSON.stringify({
    items: entries.map(([id, elixirCost]) => ({
      id,
      name: `Card ${String(id)}`,
      rarity: "common",
      elixirCost,
    })),
  });
const storedCosts = async () =>
  (await env.DB.prepare("SELECT id, elixir_cost AS cost FROM card ORDER BY id").all()).results;

let logs: ReturnType<typeof captureLogs>;
beforeEach(async () => {
  await clearSyncTables();
  await clearTodayTables();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("runCardListSync (FR-016)", () => {
  it("stores every card's ID and name with one call, and keeps the raw response", async () => {
    const { calls, result } = run(cardsText);
    const total = cardsFixture.items.length;
    expect(await result).toMatchObject({ outcome: "success", cards: total, cardsChanged: total });
    expect(calls).toEqual(["/v1/cards"]);
    expect(await cards()).toEqual(
      cardsFixture.items.map(({ id, name }) => ({ id, name })).sort((a, b) => a.id - b.id),
    );
    expect(await count("raw_response", "endpoint = 'cards' AND tag = '-'")).toBe(1);
  });

  it("needs no clan or player tag", async () => {
    const { api } = routeApi([[/\/cards$/, [cardsText]]]);
    const noTags = syncEnv({ CR_CLAN_TAG: "", CR_PLAYER_TAG: "" });
    await expect(runCardListSync(noTags, message, { api })).resolves.toMatchObject({
      outcome: "success",
    });
  });

  it("updates a changed name, adds a new card and keeps one missing from the list", async () => {
    await run(list([1, "Knight"], [2, "Archers"])).result;
    const second = await run(list([2, "Archer Queen"], [3, "Giant"])).result;
    expect(second).toMatchObject({ cards: 2, cardsChanged: 2 });
    expect(await cards()).toEqual([
      { id: 1, name: "Knight" },
      { id: 2, name: "Archer Queen" },
      { id: 3, name: "Giant" },
    ]);
  });

  it("stores each card's elixir cost, empty where the game gives none (F4 FR-017)", async () => {
    await run(costs([1, 3], [2])).result;
    expect(await storedCosts()).toEqual([
      { id: 1, cost: 3 },
      { id: 2, cost: null },
    ]);
  });

  it("updates a cost that changes, appears or goes (F4 FR-017)", async () => {
    await run(costs([1, 3], [2], [3, 5], [4, 4])).result;
    const second = await run(costs([1, 2], [2, 1], [3], [4, 4])).result;
    expect(second).toMatchObject({ cards: 4, cardsChanged: 3 });
    expect(await storedCosts()).toEqual([
      { id: 1, cost: 2 },
      { id: 2, cost: 1 },
      { id: 3, cost: null },
      { id: 4, cost: 4 },
    ]);
  });

  it("writes nothing for an unchanged list", async () => {
    await run(cardsText).result;
    expect(await run(cardsText).result).toMatchObject({ cardsChanged: 0 });
    expect(await count("raw_response", "endpoint = 'cards'")).toBe(1);
  });

  it("records and logs the run with counts only (FR-019)", async () => {
    await run(cardsText).result;
    expect(await syncRuns()).toEqual([
      expect.objectContaining({
        kind: "card-list-sync",
        outcome: "success",
        scheduled_time: message.scheduledTime,
        started_at: NOW.toISOString(),
        finished_at: NOW.toISOString(),
        error_cause: null,
      }),
    ]);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "card_list_sync.run", outcome: "success" }),
    );
    expect(logs.text()).not.toContain("Knight");
  });

  it.each([
    ["no cards", list()],
    ["a card with no name", list([1, ""])],
    ["a cost below 0", costs([1, -1])],
    ["a changed shape", JSON.stringify({ cards: [] })],
  ])("quarantines a list with %s and changes no card (FR-018)", async (_name, body) => {
    await run(list([1, "Knight"])).result;
    await expect(run(body).result).rejects.toMatchObject({
      detail: { kind: "validation", endpoint: "cards" },
    });
    expect(await count("quarantined_response", "endpoint = 'cards'")).toBe(1);
    expect(await cards()).toEqual([{ id: 1, name: "Knight" }]);
    expect((await syncRuns()).at(-1)).toMatchObject({ outcome: "failed" });
  });

  it("records an API error by status only", async () => {
    await expect(run({ status: 503, body: "secret" }).result).rejects.toMatchObject({
      detail: { kind: "api_error", status: 503, endpoint: "cards" },
    });
    expect((await syncRuns())[0]?.error_cause).not.toContain("secret");
  });
});

describe("replaying card lists (FR-018)", async () => {
  const key = await importBattleIdKey(env);
  const deps = { key, ownerTag: OWNER_TAG, now: () => NOW, parserVersion: 2, schemas: {} };
  const old = { endpoint: "cards", tag: "-", fetchedAt: "2026-12-01T05:15:00.000Z" } as const;

  it("adds missing cards but never replaces a newer name with an older one", async () => {
    await run(list([1, "New name"])).result;
    await keepRaw(env.DB, { ...old, raw: list([1, "Old name"], [2, "Archers"]) }, 1);
    await replayRaw(env.DB, deps);
    expect(await cards()).toEqual([
      { id: 1, name: "New name" },
      { id: 2, name: "Archers" },
    ]);
  });

  it("never replaces a stored elixir cost with an older one (F4 FR-024)", async () => {
    await run(costs([1, 3], [2])).result;
    await keepRaw(env.DB, { ...old, raw: costs([1, 4], [2, 9], [3, 5]) }, 1);
    await replayRaw(env.DB, deps);
    expect(await storedCosts()).toEqual([
      { id: 1, cost: 3 },
      { id: 2, cost: null },
      { id: 3, cost: 5 },
    ]);
  });

  it("stores a quarantined list once it validates, and leaves an invalid one pending", async () => {
    const issues = [{ path: [], code: "invalid_type" }];
    await quarantine(env.DB, { ...old, raw: list([1, "Knight"]), issues });
    expect(await replayQuarantine(env.DB, deps)).toMatchObject({ replayed: true });
    expect(await cards()).toEqual([{ id: 1, name: "Knight" }]);
    await quarantine(env.DB, { ...old, raw: list(), issues });
    expect(await replayQuarantine(env.DB, deps)).toMatchObject({ replayed: false });
  });
});
