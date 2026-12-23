import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { SyncError } from "../../src/ingest/battle-sync";
import { runRiverRaceSync } from "../../src/ingest/river-race-sync";
import colosseumText from "../fixtures/currentriverrace.json?raw";
import trainingText from "../fixtures/currentriverrace-training.json?raw";
import { CLAN_TAG, clearF2Tables, routeApi } from "../support/f2";
import { captureLogs, clearSyncTables, count, syncEnv, type Reply } from "../support/sync";

// The river race sync job (US1 AS 1, 5; spec edge cases; contracts/sync-jobs.md).
const NOW = new Date("2026-12-10T12:15:00.000Z");
const message = { kind: "river-race-sync", scheduledTime: NOW.toISOString() } as const;
const env2 = syncEnv({ CR_CLAN_TAG: CLAN_TAG });

function run(replies: Reply[]) {
  const { api, calls } = routeApi([[/currentriverrace$/, replies]], () => NOW);
  const promise = runRiverRaceSync(env2, message, { api, now: () => NOW });
  return { promise, calls };
}
const failure = (p: Promise<unknown>) => p.then(() => null).catch((e: unknown) => e as SyncError);
const lastRun = () =>
  env.DB.prepare("SELECT * FROM sync_run ORDER BY id DESC LIMIT 1").first<{
    kind: string;
    outcome: string;
    error_cause: string | null;
  }>();

beforeEach(async () => {
  await clearSyncTables();
  await clearF2Tables();
});

describe("runRiverRaceSync", () => {
  it("appends a timestamped snapshot and records a successful run (US1 AS 1)", async () => {
    const { promise, calls } = run([colosseumText]);
    await expect(promise).resolves.toMatchObject({ outcome: "success", periodType: "colosseum" });
    expect(calls).toEqual([`/v1/clans/${CLAN_TAG}/currentriverrace`]);
    const snap = await env.DB.prepare("SELECT * FROM race_snapshot").first<{ taken_at: string }>();
    expect(snap?.taken_at).toBe(NOW.toISOString());
    expect(await count("race_clan")).toBe(4);
    expect(await lastRun()).toMatchObject({ kind: "river-race-sync", outcome: "success" });
    expect(await count("raw_response", "endpoint = 'currentriverrace'")).toBe(1);
  });

  it("appends a snapshot on every fetch, keeping an unchanged raw body once", async () => {
    await run([trainingText]).promise;
    const { api } = routeApi([[/currentriverrace$/, [trainingText]]]);
    await runRiverRaceSync(env2, message, {
      api,
      now: () => new Date("2026-12-10T13:15:00.000Z"),
    });
    expect(await count("race_snapshot")).toBe(1 + 1);
    expect(await count("raw_response")).toBe(1);
  });

  it("stores nothing from an invalid response, quarantines it and fails (US1 AS 5)", async () => {
    const logs = captureLogs();
    const invalid = JSON.stringify({ ...JSON.parse(trainingText), clan: { tag: "#PQL00002" } });
    const err = await failure(run([invalid]).promise);
    expect(err).toBeInstanceOf(SyncError);
    expect(err?.detail).toMatchObject({ kind: "validation", endpoint: "currentriverrace" });
    expect(await count("race_snapshot")).toBe(0);
    expect(await count("quarantined_response", "endpoint = 'currentriverrace'")).toBe(1);
    expect(await lastRun()).toMatchObject({ outcome: "failed" });
    expect(logs.text()).not.toMatch(/Test Player|Test Clan/);
  });

  it.each([
    ["a 404", { status: 404, body: '{"reason":"notFound"}' }],
    ["state notInWar", JSON.stringify({ ...JSON.parse(trainingText), state: "notInWar" })],
  ] as [string, Reply][])(
    "records the period as none and succeeds when the clan is in no race (%s)",
    async (_name, reply) => {
      await expect(run([reply]).promise).resolves.toMatchObject({
        outcome: "success",
        periodType: "none",
      });
      expect(await count("race_snapshot", "period_type = 'none'")).toBe(1);
      expect(await count("race_clan")).toBe(0);
    },
  );

  it("fails with the status only on an HTTP error", async () => {
    const err = await failure(run([{ status: 503, body: "Test Clan 01" }]).promise);
    expect(err?.detail).toEqual({ kind: "api_error", status: 503, endpoint: "currentriverrace" });
    expect(await count("race_snapshot")).toBe(0);
  });

  it("fails before writing anything without a valid clan tag", async () => {
    const err = await failure(
      runRiverRaceSync(syncEnv({ CR_CLAN_TAG: "not a tag" }), message, { now: () => NOW }),
    );
    expect(err?.detail).toEqual({ kind: "missing_clan_tag" });
    expect(await count("sync_run")).toBe(0);
  });

  it("fails with missing_api_key in live mode without a key, writing nothing", async () => {
    const err = await failure(
      runRiverRaceSync(syncEnv({ CR_CLAN_TAG: CLAN_TAG, CR_API_KEY: undefined }), message),
    );
    expect(err?.detail).toEqual({ kind: "missing_api_key" });
    expect(await count("sync_run")).toBe(0);
  });
});
