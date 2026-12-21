import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { SyncError } from "../../src/ingest/battle-sync";
import { runMemberBattleSync } from "../../src/ingest/member-battle-sync";
import invalidLog from "../fixtures/battlelog-invalid.json?raw";
import memberLogB from "../fixtures/battlelog-member-b.json?raw";
import memberLog from "../fixtures/battlelog-member.json?raw";
import { CLAN_TAG, clearF2Tables, OWNER_TAG, routeApi } from "../support/f2";
import {
  API_KEY,
  captureLogs,
  clearSyncTables,
  count,
  SYNTHETIC_KEY,
  syncEnv,
  type Reply,
} from "../support/sync";

// The member battle sync job (US4 AS 4, 5; FR-010, FR-011).
const NOW = new Date("2026-12-10T14:15:00.000Z");
const MATE_A = "#PQL00028";
const MATE_B = "#PQL00029";
const MATE_C = "#PQL0002P";
const env2 = syncEnv({ CR_CLAN_TAG: CLAN_TAG });
const message = (tags: string[]) =>
  ({ kind: "member-battle-sync", scheduledTime: NOW.toISOString(), tags }) as const;

function sync(tags: string[], logs: Record<string, Reply>, e = env2) {
  const { api, calls } = routeApi(
    Object.entries(logs).map(([tag, reply]): [RegExp, Reply[]] => [
      new RegExp(`/players/${tag}/battlelog$`),
      [reply],
    ]),
    () => NOW,
  );
  return { promise: runMemberBattleSync(e, message(tags), { api, now: () => NOW }), calls };
}
const failure = (p: Promise<unknown>) => p.then(() => null).catch((e: unknown) => e as SyncError);

beforeEach(async () => {
  await clearSyncTables();
  await clearF2Tables();
});

describe("runMemberBattleSync", () => {
  it("stores each clanmate's battles once and records the run (US4 AS 4)", async () => {
    const { promise, calls } = sync([MATE_A, MATE_B], {
      [MATE_A]: memberLog,
      [MATE_B]: memberLogB,
    });
    await expect(promise).resolves.toMatchObject({
      outcome: "success",
      players: 2,
      playersFailed: 0,
      battlesFetched: 7,
      battlesNew: 6,
    });
    expect(calls).toEqual([`/v1/players/${MATE_A}/battlelog`, `/v1/players/${MATE_B}/battlelog`]);
    expect(await count("battle")).toBe(6);
    const run = await env.DB.prepare(
      "SELECT kind, outcome, battles_fetched, battles_new FROM sync_run",
    ).first();
    expect(run).toEqual({
      kind: "member-battle-sync",
      outcome: "success",
      battles_fetched: 7,
      battles_new: 6,
    });
    expect(await count("raw_response", `endpoint = 'battlelog' AND tag = '${MATE_A}'`)).toBe(1);
  });

  it("never fetches the owner's log, even if given (FR-010)", async () => {
    const { promise, calls } = sync([OWNER_TAG, MATE_A], { [MATE_A]: memberLog });
    await expect(promise).resolves.toMatchObject({ players: 1 });
    expect(calls).not.toContain(`/v1/players/${OWNER_TAG}/battlelog`);
  });

  it("skips an unchanged log without parsing it again", async () => {
    await sync([MATE_A], { [MATE_A]: memberLog }).promise;
    await expect(sync([MATE_A], { [MATE_A]: memberLog }).promise).resolves.toMatchObject({
      battlesFetched: 5,
      battlesNew: 0,
    });
    expect(await count("raw_response")).toBe(1);
  });

  it("still syncs the others when one player's log errors and one is invalid (US4 AS 5)", async () => {
    const logs = captureLogs();
    const { promise } = sync([MATE_A, MATE_C, MATE_B], {
      [MATE_A]: { status: 500, body: "Test Player 008" },
      [MATE_C]: invalidLog,
      [MATE_B]: memberLogB,
    });
    const err = await failure(promise);
    expect(err).toBeInstanceOf(SyncError);
    expect(err?.detail).toEqual({ kind: "api_error", status: 500, endpoint: "battlelog" });
    expect(await count("battle")).toBe(2);
    expect(await count("quarantined_response", `tag = '${MATE_C}'`)).toBe(1);
    const run = await env.DB.prepare("SELECT outcome FROM sync_run").first();
    expect(run).toEqual({ outcome: "failed" });
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "member_battle_sync.run", players: 3, playersFailed: 2 }),
    );
    // Neither the logs nor the error carry a tag, name or secret.
    const text = logs.text() + JSON.stringify(err) + String(err);
    expect(text).not.toMatch(/PQL|Test Player|Test Clan/);
    for (const secret of [SYNTHETIC_KEY, API_KEY]) expect(text).not.toContain(secret);
  });

  it("logs a possible gap, without a tag, when every fetched battle was new", async () => {
    const logs = captureLogs();
    await sync([MATE_A], { [MATE_A]: memberLog }).promise;
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "member_battle_sync.possible_gap", battlesFetched: 5 }),
    );
  });

  it("fails before writing anything without BATTLE_ID_KEY", async () => {
    const { promise, calls } = sync(
      [MATE_A],
      { [MATE_A]: memberLog },
      syncEnv({ CR_CLAN_TAG: CLAN_TAG, BATTLE_ID_KEY: undefined }),
    );
    expect((await failure(promise))?.detail).toEqual({ kind: "missing_battle_id_key" });
    expect(calls).toEqual([]);
    expect(await count("sync_run")).toBe(0);
  });
});
