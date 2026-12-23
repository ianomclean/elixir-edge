import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { importBattleIdKey } from "../../src/battles/battle-id";
import { SyncError } from "../../src/ingest/battle-sync";
import { keepRaw } from "../../src/ingest/raw-store";
import { normaliseRaceLog, runRaceLogSync } from "../../src/ingest/race-log-sync";
import { RAW_RETENTION_DAYS } from "../../src/ingest/retention";
import { replayRaw } from "../../src/ingest/replay";
import { RiverRaceLogSchema } from "../../src/ingest/schemas";
import raceLogText from "../fixtures/riverracelog.json?raw";
import { CLAN_TAG, clearF2Tables, OWNER_TAG, routeApi } from "../support/f2";
import { captureLogs, clearSyncTables, count, syncEnv, type Reply } from "../support/sync";

// The race log sync job (US5 AS 1–3; FR-009, research.md R9).
const NOW = new Date("2026-12-10T11:45:00.000Z");
const message = { kind: "race-log-sync", scheduledTime: NOW.toISOString() } as const;
const env2 = syncEnv({ CR_CLAN_TAG: CLAN_TAG });
const raceLog = JSON.parse(raceLogText) as { items: Record<string, unknown>[] };
const participantTags = RiverRaceLogSchema.parse(raceLog).items.flatMap((r) =>
  r.standings.flatMap((s) => s.clan.participants.map((p) => p.tag)),
);
const holdsParticipants = (text: string) =>
  /Test Player|decksUsed|participants/.test(text) || participantTags.some((t) => text.includes(t));

function sync(reply: Reply, at = NOW) {
  const { api } = routeApi([[/riverracelog$/, [reply]]], () => at);
  return runRaceLogSync(env2, message, { api, now: () => at, retention: () => Promise.resolve() });
}
const failure = (p: Promise<unknown>) => p.then(() => null).catch((e: unknown) => e as SyncError);

beforeEach(async () => {
  await clearSyncTables();
  await clearF2Tables();
});

describe("normaliseRaceLog", () => {
  it("gives each race's season, section, finish time and trophy change, and five clans", () => {
    const races = normaliseRaceLog(RiverRaceLogSchema.parse(raceLog), CLAN_TAG);
    expect(races.map((r) => r.race)).toEqual([
      { seasonId: 130, sectionIndex: 1, finishedAt: "2026-12-07T09:45:12.000Z", trophyChange: 10 },
      { seasonId: 130, sectionIndex: 0, finishedAt: "2026-11-30T09:44:10.000Z", trophyChange: 10 },
    ]);
    expect(races[0]?.clans[0]).toEqual({
      rank: 1,
      clanTag: CLAN_TAG,
      name: "Test Clan 01",
      fame: 10000,
    });
    expect(races[0]?.clans).toHaveLength(5);
  });

  it("never holds participant data (US5 AS 3)", () => {
    const text = JSON.stringify(normaliseRaceLog(RiverRaceLogSchema.parse(raceLog), CLAN_TAG));
    expect(participantTags.length).toBeGreaterThan(0);
    expect(holdsParticipants(text)).toBe(false);
  });
});

describe("runRaceLogSync", () => {
  it("stores each finished race with its five clans (US5 AS 1)", async () => {
    await expect(sync(raceLogText)).resolves.toMatchObject({
      outcome: "success",
      racesFetched: 2,
      racesNew: 2,
    });
    expect(await count("finished_race")).toBe(2);
    expect(await count("finished_race_clan")).toBe(10);
    const run = await env.DB.prepare("SELECT kind, outcome FROM sync_run").first();
    expect(run).toEqual({ kind: "race-log-sync", outcome: "success" });
  });

  it("stores a race already stored only once, and a later one that adds a race once (US5 AS 2)", async () => {
    await sync(raceLogText);
    await expect(sync(raceLogText)).resolves.toMatchObject({ racesNew: 0 });
    const later = structuredClone(raceLog);
    const newest = structuredClone(later.items[0]);
    if (!newest) throw new Error("no race");
    newest.sectionIndex = 2;
    newest.createdDate = "20261214T094500.000Z";
    later.items.unshift(newest);
    await expect(sync(JSON.stringify(later))).resolves.toMatchObject({
      racesFetched: 3,
      racesNew: 1,
    });
    expect(await count("finished_race")).toBe(3);
    expect(await count("finished_race_clan")).toBe(15);
  });

  it("stores no participant tag or name anywhere (US5 AS 3)", async () => {
    await sync(raceLogText);
    for (const table of [
      "finished_race",
      "finished_race_clan",
      "race_participant",
      "member_snapshot",
      "clan_member",
    ]) {
      const rows = await env.DB.prepare(`SELECT * FROM ${table}`).all();
      expect(holdsParticipants(JSON.stringify(rows.results))).toBe(false);
    }
  });

  it("quarantines an invalid log and stores nothing from it", async () => {
    const logs = captureLogs();
    const err = await failure(sync(JSON.stringify({ items: [{ seasonId: 130 }] })));
    expect(err?.detail).toMatchObject({ kind: "validation", endpoint: "riverracelog" });
    expect(await count("finished_race")).toBe(0);
    expect(await count("quarantined_response", "endpoint = 'riverracelog'")).toBe(1);
    expect(logs.text()).not.toMatch(/PQL|Test Clan/);
  });

  it("is rebuilt by replay without duplicates", async () => {
    await keepRaw(
      env.DB,
      { endpoint: "riverracelog", tag: CLAN_TAG, fetchedAt: NOW.toISOString(), raw: raceLogText },
      1,
    );
    const key = await importBattleIdKey(env);
    const deps = { key, ownerTag: OWNER_TAG, now: () => NOW, schemas: {} };
    await replayRaw(env.DB, { ...deps, parserVersion: 2 });
    await sync(raceLogText);
    expect(await count("finished_race")).toBe(2);
  });
});

describe("runRaceLogSync runs retention (research.md R6)", () => {
  const raw = { endpoint: "battlelog", tag: OWNER_TAG, raw: "[1]" } as const;
  const old = new Date(NOW.getTime() - (RAW_RETENTION_DAYS + 1) * 86_400_000).toISOString();

  it("after storing, with the run's clock and the owner's tag", async () => {
    captureLogs();
    await keepRaw(env.DB, { ...raw, fetchedAt: old });
    await env.DB.prepare(
      "INSERT INTO clan_member (tag, name, first_seen_at, left_at) VALUES (?, 'Test Player 001', ?, ?)",
    )
      .bind(OWNER_TAG, old, old.replace("2026", "2025"))
      .run();
    const { api } = routeApi([[/riverracelog$/, [raceLogText]]], () => NOW);
    await runRaceLogSync(env2, message, { api, now: () => NOW });
    expect(await count("raw_response", `fetched_at = '${old}'`)).toBe(0);
    expect(await count("finished_race")).toBe(2);
    // The owner's record is never deleted, even with a leave time.
    expect(await count("clan_member")).toBe(1);
  });

  it("runs retention even when the fetch fails", async () => {
    captureLogs();
    await keepRaw(env.DB, { ...raw, fetchedAt: old });
    const { api } = routeApi([[/riverracelog$/, [{ status: 503 }]]], () => NOW);
    await failure(runRaceLogSync(env2, message, { api, now: () => NOW }));
    expect(await count("raw_response", `fetched_at = '${old}'`)).toBe(0);
  });

  it("fails with cause retention when clean-up fails, after storing races", async () => {
    captureLogs();
    const { api } = routeApi([[/riverracelog$/, [raceLogText]]], () => NOW);
    const err = await failure(
      runRaceLogSync(env2, message, {
        api,
        now: () => NOW,
        retention: () => Promise.reject(new Error("D1 error mentioning #PQL00000")),
      }),
    );
    expect(err?.detail).toEqual({ kind: "retention" });
    expect(await count("finished_race")).toBe(2);
  });
});
