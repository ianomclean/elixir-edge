import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importBattleIdKey } from "../../src/battles/battle-id";
import { runClanRankingSync } from "../../src/ingest/clan-ranking-sync";
import { keepRaw, quarantine } from "../../src/ingest/raw-store";
import { replayQuarantine, replayRaw } from "../../src/ingest/replay";
import { runRetention } from "../../src/ingest/retention";
import rankingsText from "../fixtures/clanrankings.json?raw";
import { CLAN_TAG, OWNER_TAG, routeApi } from "../support/f2";
import { clearTodayTables, rankingBody } from "../support/f3";
import {
  captureLogs,
  clearSyncTables,
  count,
  syncEnv,
  syncRuns,
  type Reply,
} from "../support/sync";

const NOW = new Date("2026-12-10T12:45:02.000Z");
const message = { kind: "clan-ranking-sync", scheduledTime: "2026-12-10T12:45:00.000Z" } as const;
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

const run = (reply: Reply, now = NOW) => {
  const { api, calls } = routeApi([[/\/rankings\/clans$/, [reply]]], () => now);
  const jobEnv = syncEnv({ CR_CLAN_TAG: CLAN_TAG });
  return { calls, result: runClanRankingSync(jobEnv, message, { api, now: () => now }) };
};
const rankings = async () =>
  (await env.DB.prepare("SELECT * FROM clan_ranking ORDER BY fetched_at").all()).results;

let logs: ReturnType<typeof captureLogs>;
beforeEach(async () => {
  await clearSyncTables();
  await clearTodayTables();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("runClanRankingSync (FR-014, FR-015)", () => {
  it("US4 AS5: stores only the time, our clan's tag and rank, and how many are listed", async () => {
    const { calls, result } = run(rankingsText);
    expect(await result).toMatchObject({ outcome: "success", listed: true, clansListed: 5 });
    expect(calls).toEqual(["/v1/locations/57000248/rankings/clans"]);
    expect(await rankings()).toEqual([
      { clan_tag: CLAN_TAG, fetched_at: NOW.toISOString(), rank: 3, clans_listed: 5 },
    ]);
  });

  it("asks for the whole list", async () => {
    const urls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      urls.push(input instanceof Request ? input.url : input.toString());
      return Promise.resolve(new Response(rankingsText));
    });
    await runClanRankingSync(syncEnv({ CR_API_MODE: "live", CR_CLAN_TAG: CLAN_TAG }), message);
    expect(urls.map((url) => new URL(url).search)).toEqual(["?limit=1000"]);
  });

  it("stores no rank when the clan is not among the 999 listed", async () => {
    expect(await run(rankingBody(999, null)).result).toMatchObject({
      listed: false,
      clansListed: 999,
    });
    expect(await rankings()).toMatchObject([{ rank: null, clans_listed: 999 }]);
  });

  it("appends a record for every fetch, even when nothing changed, and keeps the raw once", async () => {
    await run(rankingBody(999, 121)).result;
    await run(rankingBody(999, 121), new Date("2026-12-10T13:45:02.000Z")).result;
    expect(await rankings()).toHaveLength(2);
    expect(await count("raw_response", `endpoint = 'clanrankings' AND tag = '${CLAN_TAG}'`)).toBe(
      1,
    );
  });

  it.each([
    ["an empty list", JSON.stringify({ items: [] })],
    ["a changed shape", JSON.stringify({ clans: [] })],
    ["a rank of 0", rankingBody(3, 1).replace('"rank":1', '"rank":0')],
  ])("quarantines %s and stores no record (FR-018)", async (_name, body) => {
    await expect(run(body).result).rejects.toMatchObject({
      detail: { kind: "validation", endpoint: "clanrankings" },
    });
    expect(await rankings()).toEqual([]);
    expect(await count("quarantined_response", "endpoint = 'clanrankings'")).toBe(1);
  });

  it("records the run and logs neither a tag nor a clan's name (FR-019)", async () => {
    await run(rankingsText).result;
    await expect(run({ status: 429, body: "Test Clan 01" }).result).rejects.toMatchObject({
      detail: { kind: "api_error", status: 429 },
    });
    expect(await syncRuns()).toMatchObject([
      { kind: "clan-ranking-sync", outcome: "success", error_cause: null },
      { kind: "clan-ranking-sync", outcome: "failed" },
    ]);
    expect(logs.text()).not.toMatch(/PQL|Test Clan/);
  });

  it("fails without a clan tag before calling the API", async () => {
    const { api, calls } = routeApi([[/./, [rankingsText]]]);
    await expect(
      runClanRankingSync(syncEnv({ CR_CLAN_TAG: "" }), message, { api }),
    ).rejects.toMatchObject({ detail: { kind: "missing_clan_tag" } });
    expect(calls).toEqual([]);
  });
});

describe("replaying rankings (FR-018)", async () => {
  const key = await importBattleIdKey(env);
  const deps = { key, ownerTag: OWNER_TAG, now: () => NOW, parserVersion: 2, schemas: {} };
  const kept = (fetchedAt: string, raw: string) => ({
    endpoint: "clanrankings" as const,
    tag: CLAN_TAG,
    fetchedAt,
    raw,
  });

  it("never duplicates a record, and rebuilds a missing one", async () => {
    await run(rankingsText).result;
    await env.DB.prepare("UPDATE raw_response SET parser_version = 1").run();
    await keepRaw(env.DB, kept(hoursAgo(1), rankingBody(999, 7)), 1);
    await replayRaw(env.DB, deps);
    expect(await rankings()).toMatchObject([
      { fetched_at: hoursAgo(1), rank: 7 },
      { fetched_at: NOW.toISOString(), rank: 3 },
    ]);
  });

  it("stores no record that retention would delete at once (SC-007)", async () => {
    await keepRaw(env.DB, kept(hoursAgo(48), rankingBody(999, 7)), 1);
    await keepRaw(env.DB, kept(hoursAgo(47), rankingBody(999, 8)), 1);
    expect(await replayRaw(env.DB, deps)).toMatchObject({ replayed: 2 });
    expect(await rankings()).toMatchObject([{ rank: 8 }]);
  });

  it("replays a quarantined response once it validates, and leaves an invalid one", async () => {
    const issues = [{ path: [], code: "invalid_type" }];
    await quarantine(env.DB, { ...kept(hoursAgo(1), rankingsText), issues });
    expect(await replayQuarantine(env.DB, deps)).toMatchObject({ replayed: true });
    expect(await rankings()).toMatchObject([{ rank: 3 }]);
    await quarantine(env.DB, { ...kept(hoursAgo(1), "{}"), issues });
    expect(await replayQuarantine(env.DB, deps)).toMatchObject({ replayed: false });
  });
});

describe("retention of ranking records (FR-015, SC-007)", () => {
  it("deletes records once 48 hours old, and no newer one", async () => {
    for (const h of [72, 48, 47.9, 0]) {
      await env.DB.prepare("INSERT INTO clan_ranking VALUES (?, ?, NULL, 999)")
        .bind(CLAN_TAG, hoursAgo(h))
        .run();
    }
    const result = await runRetention(env.DB, NOW, { ownerTag: OWNER_TAG });
    expect(result.rankingsDeleted).toBe(2);
    expect(await rankings()).toMatchObject([
      { fetched_at: hoursAgo(47.9) },
      { fetched_at: hoursAgo(0) },
    ]);
  });
});
