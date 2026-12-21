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

describe("runClanSync: leaves (US3)", () => {
  const T3 = new Date("2026-12-10T13:00:00.000Z");
  const leftAt = async (n: number) =>
    (
      await env.DB.prepare("SELECT left_at FROM clan_member WHERE tag = ?")
        .bind(memberTag(n))
        .first<{ left_at: string | null }>()
    )?.left_at;

  it("records a missing member as left at that fetch's time and keeps their data (US3 AS 1)", async () => {
    await clanSync(T1, memberList(3)).promise;
    await expect(clanSync(T2, memberList(3, { skip: [2] })).promise).resolves.toMatchObject({
      membersLeft: 1,
    });
    expect(await leftAt(2)).toBe(T2.toISOString());
    expect(await count("member_snapshot", `tag = '${memberTag(2)}'`)).toBe(1);
    const run = await env.DB.prepare(
      "SELECT members_left FROM sync_run ORDER BY id DESC LIMIT 1",
    ).first();
    expect(run).toEqual({ members_left: 1 });
  });

  it("cancels the pending deletion of a member who rejoins (US3 AS 4)", async () => {
    await clanSync(T1, memberList(3)).promise;
    await clanSync(T2, memberList(3, { skip: [2] })).promise;
    await clanSync(T3, memberList(3)).promise;
    expect(await leftAt(2)).toBeNull();
  });

  it("never marks the owner as having left (US3 AS 6)", async () => {
    await clanSync(T1, memberList(3)).promise;
    await clanSync(T2, memberList(3, { owner: false })).promise;
    expect(await count("clan_member", `tag = '${OWNER_TAG}' AND left_at IS NULL`)).toBe(1);
  });

  it.each([
    ["empty", JSON.stringify({ items: [] })],
    ["under half of 40", memberList(14)],
  ])("refuses a member list that is %s: nobody left, run failed (US3 AS 7)", async (_n, list) => {
    await clanSync(T1, memberList(39)).promise;
    const logs = captureLogs();
    const err = await failure(clanSync(T2, list).promise);
    expect(err?.detail).toMatchObject({ kind: "implausible_member_list" });
    expect(await count("clan_member", "left_at IS NOT NULL")).toBe(0);
    expect(await count("member_snapshot", `taken_at = '${T2.toISOString()}'`)).toBe(0);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "clan_sync.implausible_member_list", previous: 40 }),
    );
  });

  it("treats a listed member unseen for over 90 days as left (US3 AS 8)", async () => {
    await clanSync(T1, memberList(2)).promise;
    const stale = member(1, { lastSeen: "20260901T000000.000Z" });
    await clanSync(T2, memberList(1, { extra: [stale] })).promise;
    expect(await leftAt(1)).toBe(T2.toISOString());
    expect(await count("member_snapshot", `tag = '${memberTag(1)}'`)).toBe(1);
  });
});
