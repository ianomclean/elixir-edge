import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { SyncError } from "../../src/ingest/battle-sync";
import { runClanSync } from "../../src/ingest/clan-sync";
import {
  CLAN_TAG,
  clanBody,
  clearF2Tables,
  member,
  memberList,
  memberTag,
  OWNER_TAG,
  routeApi,
} from "../support/f2";
import { captureLogs, clearSyncTables, count, syncEnv, type Reply } from "../support/sync";

// The clan and members sync job (US2; contracts/sync-jobs.md).
const T1 = new Date("2026-12-10T12:00:00.000Z");
const T2 = new Date("2026-12-10T12:30:00.000Z");
const message = (t: Date) => ({ kind: "clan-sync", scheduledTime: t.toISOString() }) as const;
const env2 = syncEnv({ CR_CLAN_TAG: CLAN_TAG });

function clanSync(at: Date, members: Reply, clan: Reply = clanBody()) {
  const { api, calls } = routeApi(
    [
      [/\/members$/, [members]],
      [/\/clans\/[^/]+$/, [clan]],
    ],
    () => at,
  );
  return { promise: runClanSync(env2, message(at), { api, now: () => at }), calls };
}
const failure = (p: Promise<unknown>) => p.then(() => null).catch((e: unknown) => e as SyncError);
const rows = async <T>(sql: string) => (await env.DB.prepare(sql).all<T>()).results;

beforeEach(async () => {
  await clearSyncTables();
  await clearF2Tables();
});

describe("runClanSync (US2)", () => {
  it("appends a clan snapshot and one member snapshot per member, stamped in UTC (US2 AS 1)", async () => {
    const { promise, calls } = clanSync(T1, memberList(3));
    await expect(promise).resolves.toMatchObject({
      outcome: "success",
      membersListed: 4,
      membersJoined: 4,
    });
    expect(calls).toEqual([`/v1/clans/${CLAN_TAG}`, `/v1/clans/${CLAN_TAG}/members`]);
    expect(
      await rows(
        "SELECT clan_tag, taken_at, name, clan_score, clan_war_trophies, member_count FROM clan_snapshot",
      ),
    ).toEqual([
      {
        clan_tag: CLAN_TAG,
        taken_at: T1.toISOString(),
        name: "Test Clan 01",
        clan_score: 138419,
        clan_war_trophies: 4658,
        member_count: 5,
      },
    ]);
    expect(await count("member_snapshot", `taken_at = '${T1.toISOString()}'`)).toBe(4);
    const run = await env.DB.prepare(
      "SELECT kind, outcome, members_listed, members_joined FROM sync_run",
    ).first();
    expect(run).toEqual({
      kind: "clan-sync",
      outcome: "success",
      members_listed: 4,
      members_joined: 4,
    });
  });

  it("stores a name once on the member record, updated when it changes (US2 AS 2)", async () => {
    await clanSync(T1, memberList(1)).promise;
    const renamed = JSON.stringify({ items: [member(0, { name: "Test Player 999" })] });
    await clanSync(T2, renamed, clanBody(1)).promise;
    expect(await rows("SELECT name FROM clan_member WHERE tag = '" + memberTag(0) + "'")).toEqual([
      { name: "Test Player 999" },
    ]);
    const snapshots = JSON.stringify(await rows("SELECT * FROM member_snapshot"));
    expect(snapshots).not.toMatch(/Test Player|Test Clan/);
  });

  it("appends new snapshots and never modifies earlier ones (US2 AS 3)", async () => {
    await clanSync(T1, memberList(2)).promise;
    const before = await rows("SELECT * FROM member_snapshot ORDER BY id");
    const clanBefore = await rows("SELECT * FROM clan_snapshot ORDER BY id");
    await clanSync(T2, memberList(2)).promise;
    expect(await count("member_snapshot")).toBe(6);
    expect(await count("clan_snapshot")).toBe(2);
    expect((await rows("SELECT * FROM member_snapshot ORDER BY id")).slice(0, 3)).toEqual(before);
    expect((await rows("SELECT * FROM clan_snapshot ORDER BY id")).slice(0, 1)).toEqual(clanBefore);
  });

  it("records a first-time player as a member from that fetch's time (US2 AS 4)", async () => {
    await clanSync(T1, memberList(1)).promise;
    await clanSync(T2, memberList(2)).promise;
    expect(
      await rows(`SELECT first_seen_at, left_at FROM clan_member WHERE tag = '${memberTag(1)}'`),
    ).toEqual([{ first_seen_at: T2.toISOString(), left_at: null }]);
  });

  it.each([
    [
      "the member list",
      "members",
      JSON.stringify({ items: [{ tag: "#PQL00028", name: "Test Player 008" }] }),
      clanBody(),
    ],
    [
      "the clan",
      "clan",
      memberList(1, { skip: [0] }),
      JSON.stringify({ tag: CLAN_TAG, name: "Test Clan 01" }),
    ],
  ])(
    "when %s fails validation: quarantined, nothing derived from it, run failed, nobody left (US2 AS 5)",
    async (_name, endpoint, members, clan) => {
      await clanSync(T1, memberList(2)).promise;
      const logs = captureLogs();
      const err = await failure(clanSync(T2, members, clan).promise);
      expect(err?.detail).toMatchObject({ kind: "validation", endpoint });
      expect(await count("quarantined_response", `endpoint = '${endpoint}'`)).toBe(1);
      expect(await count("clan_member", "left_at IS NOT NULL")).toBe(0);
      const taken = `taken_at = '${T2.toISOString()}'`;
      expect(await count(endpoint === "clan" ? "clan_snapshot" : "member_snapshot", taken)).toBe(0);
      expect(logs.text()).not.toMatch(/Test Player|Test Clan|PQL/);
    },
  );

  it("warns, without a tag, when the owner is not listed, and carries on", async () => {
    const logs = captureLogs();
    await expect(clanSync(T1, memberList(2, { owner: false })).promise).resolves.toMatchObject({
      outcome: "success",
    });
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "clan_sync.owner_not_listed" }),
    );
    expect(logs.text()).not.toContain(OWNER_TAG);
  });

  it("keeps raw responses, once each while unchanged", async () => {
    await clanSync(T1, memberList(2)).promise;
    await clanSync(T2, memberList(2)).promise;
    expect(await count("raw_response", "endpoint = 'clan'")).toBe(1);
    expect(await count("raw_response", "endpoint = 'members'")).toBe(1);
  });
});
