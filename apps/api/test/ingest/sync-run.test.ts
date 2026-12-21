import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { SyncError } from "../../src/ingest/battle-sync";
import { fetchStep, runSyncJob } from "../../src/ingest/sync-run";
import membersText from "../fixtures/members.json?raw";
import { CLAN_TAG, routeApi } from "../support/f2";
import { captureLogs, clearSyncTables, count } from "../support/sync";

// The run lifecycle shared by F2 jobs (contracts/sync-jobs.md "Run lifecycle").
const NOW = new Date("2026-12-10T12:00:00.000Z");
const spec = (summary = { membersListed: null as number | null }) => ({
  kind: "clan-sync" as const,
  scheduledTime: "2026-12-10T12:00:00.000Z",
  now: () => NOW,
  summary,
});

interface RunRow {
  kind: string;
  outcome: string;
  members_listed: number | null;
  error_cause: string | null;
  finished_at: string | null;
  include_profile: number;
}
const runs = async () =>
  (await env.DB.prepare("SELECT * FROM sync_run ORDER BY id").all<RunRow>()).results;

beforeEach(clearSyncTables);

describe("runSyncJob", () => {
  it("records a successful run with its kind and counts, and logs <job>.run", async () => {
    const logs = captureLogs();
    const result = await runSyncJob(env.DB, spec(), (run) => {
      run.summary.membersListed = 5;
      return Promise.resolve();
    });
    expect(result).toEqual({ outcome: "success", membersListed: 5 });
    expect(await runs()).toMatchObject([
      {
        kind: "clan-sync",
        outcome: "success",
        members_listed: 5,
        error_cause: null,
        finished_at: NOW.toISOString(),
        include_profile: 0,
      },
    ]);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "clan_sync.run", outcome: "success", membersListed: 5 }),
    );
  });

  it("records the first failure as {kind, ...} only and throws a SyncError", async () => {
    const err = await runSyncJob(env.DB, spec(), (run) => {
      run.fail({ kind: "implausible_member_list" });
      run.fail({ kind: "storage" });
      return Promise.resolve();
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SyncError);
    expect((err as SyncError).message).toBe("Sync failed: implausible_member_list");
    const [row] = await runs();
    expect(row?.outcome).toBe("failed");
    expect(JSON.parse(row?.error_cause ?? "null")).toEqual({ kind: "implausible_member_list" });
  });

  it("fails with cause storage, never the error's text, when the body throws", async () => {
    const logs = captureLogs();
    const err = await runSyncJob(env.DB, spec(), () =>
      Promise.reject(new Error("D1 error about #PQL00028 Test Player 008")),
    ).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({ kind: "storage" });
    expect(logs.text()).not.toMatch(/PQL00028|Test Player/);
  });

  it("writes nothing when preparation failed", async () => {
    const err = await runSyncJob(
      env.DB,
      { ...spec(), prepareFailure: { kind: "missing_clan_tag" } },
      () => Promise.reject(new Error("must not run")),
    ).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({ kind: "missing_clan_tag" });
    expect(await count("sync_run")).toBe(0);
  });
});

describe("fetchStep", () => {
  it("returns a valid response", async () => {
    const { api } = routeApi([[/members$/, [membersText]]]);
    await runSyncJob(env.DB, spec(), async (run) => {
      const result = await fetchStep(run, "members", CLAN_TAG, () =>
        api.fetchClanMembers(CLAN_TAG),
      );
      expect(result?.raw).toBe(membersText);
    });
  });

  it("quarantines an invalid response under its endpoint and fails with validation", async () => {
    const logs = captureLogs();
    const { api } = routeApi([
      [/members$/, ['{"items":[{"tag":"#PQL00028","name":"Test Player 008"}]}']],
    ]);
    const err = await runSyncJob(env.DB, spec(), async (run) => {
      expect(
        await fetchStep(run, "members", CLAN_TAG, () => api.fetchClanMembers(CLAN_TAG)),
      ).toBeNull();
    }).catch((e: unknown) => e);
    expect((err as SyncError).detail).toMatchObject({ kind: "validation", endpoint: "members" });
    expect(await count("quarantined_response", "endpoint = 'members'")).toBe(1);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "clan_sync.quarantined", endpoint: "members" }),
    );
    expect(logs.text()).not.toMatch(/PQL00028|Test Player/);
  });

  it("classifies an HTTP error with its status only", async () => {
    const { api } = routeApi([[/members$/, [{ status: 503, body: "Test Player 008" }]]]);
    const err = await runSyncJob(env.DB, spec(), async (run) => {
      await fetchStep(run, "members", CLAN_TAG, () => api.fetchClanMembers(CLAN_TAG));
    }).catch((e: unknown) => e);
    expect((err as SyncError).detail).toEqual({
      kind: "api_error",
      status: 503,
      endpoint: "members",
    });
  });
});
