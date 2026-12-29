import { env } from "cloudflare:workers";
import { beforeEach, expect, it } from "vitest";
import { runCardListSync } from "../../src/ingest/card-list-sync";
import { runClanRankingSync } from "../../src/ingest/clan-ranking-sync";
import { runNewsSync } from "../../src/ingest/news-sync";
import { CLAN_TAG } from "../support/f2";
import {
  clearTodayTables,
  rankingBody,
  storeBattles,
  storeProfile,
  storeRace,
  storeRun,
  todayAt,
} from "../support/f3";
import { captureLogs, clearSyncTables, syncEnv } from "../support/sync";

const NOW = "2026-12-10T14:05:00.000Z";
const SYNCED = "2026-12-10T14:00:02.000Z";
const scheduledTime = "2026-12-10T13:45:00.000Z";
/** Any tag, a name of a player or clan in the fixtures, and the names a stored row would use. */
const PERSONAL = /#[0289PYLQGRJCUV]{3,}|Test (?:Player|Clan)/;

beforeEach(async () => {
  await clearSyncTables();
  await clearTodayTables();
  captureLogs();
});

it("F3 stores no player's data, and no clan's but the configured one (FR-020, FR-021, SC-007)", async () => {
  const jobEnv = syncEnv({ CR_API_MODE: "fixtures", CR_CLAN_TAG: CLAN_TAG });
  await runClanRankingSync(jobEnv, { kind: "clan-ranking-sync", scheduledTime });
  await runCardListSync(jobEnv, { kind: "card-list-sync", scheduledTime });
  await runNewsSync(jobEnv, { kind: "news-sync", scheduledTime });
  for (const table of ["clan_ranking", "card", "headline", "sync_run"]) {
    const { results } = await env.DB.prepare(`SELECT * FROM ${table}`).all();
    expect(results.length, table).toBeGreaterThan(0);
    expect(JSON.stringify(results).replaceAll(CLAN_TAG, ""), table).not.toMatch(PERSONAL);
  }
});

it("the response holds no tag and no player's name, and clans' names in the race only (FR-002; F4b FR-032)", async () => {
  expect(rankingBody(5, 1)).toMatch(PERSONAL);
  await storeBattles([{ time: SYNCED, result: "win", teammate: true }]);
  await storeProfile(SYNCED, 9000);
  await storeRace({ takenAt: SYNCED, periodIndex: 3, clans: [{ fame: 200 }, { fame: 100 }] });
  await storeRun("battle-sync", SYNCED, { battlesFetched: 1 });
  await env.DB.prepare("INSERT INTO clan_ranking VALUES (?, ?, 3, 999)")
    .bind(CLAN_TAG, SYNCED)
    .run();
  const today = await todayAt(NOW);
  expect(today).toMatchObject({ race: { status: "ok" }, ukRank: { status: "ok" } });
  const { race, ...others } = today;
  expect(JSON.stringify(others)).not.toMatch(PERSONAL);
  expect(JSON.stringify(race)).not.toMatch(/#|Test Player/);
});
