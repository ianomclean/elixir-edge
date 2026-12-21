import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { importBattleIdKey } from "../../src/battles/battle-id";
import { keepRaw, quarantine, type Endpoint } from "../../src/ingest/raw-store";
import { replayQuarantine, replayRaw } from "../../src/ingest/replay";
import invalidLog from "../fixtures/battlelog-invalid.json?raw";
import memberLog from "../fixtures/battlelog-member.json?raw";
import clanText from "../fixtures/clan.json?raw";
import colosseumText from "../fixtures/currentriverrace.json?raw";
import membersText from "../fixtures/members.json?raw";
import { CLAN_TAG, clearF2Tables, memberList, memberTag, OWNER_TAG } from "../support/f2";
import { captureLogs, clearSyncTables, count } from "../support/sync";

// Replay of F2's raw and quarantined responses (FR-015, research.md R7): re-validated, stored
// through the same idempotent paths, never duplicating and never changing membership.
const key = await importBattleIdKey(env);
const NOW = new Date("2026-12-10T13:00:00.000Z");
const FETCHED = "2026-12-10T12:00:00.000Z";
const MATE_A = "#PQL00028";
const deps = { key, ownerTag: OWNER_TAG, now: () => NOW, parserVersion: 2, schemas: {} };

const keep = (endpoint: Endpoint, tag: string, raw: string) =>
  keepRaw(env.DB, { endpoint, tag, fetchedAt: FETCHED, raw }, 1);

async function addMember(tag: string, leftAt: string | null = null) {
  await env.DB.prepare(
    "INSERT INTO clan_member (tag, name, first_seen_at, left_at) VALUES (?, 'Test Player 700', ?, ?)",
  )
    .bind(tag, "2026-11-01T00:00:00.000Z", leftAt)
    .run();
}

/** Re-parses every kept raw response twice, as after two parser bumps. */
async function replayAllTwice() {
  for (const version of [2, 3]) {
    for (;;) {
      const { replayed } = await replayRaw(env.DB, { ...deps, parserVersion: version });
      if (replayed === 0) break;
    }
  }
}

beforeEach(async () => {
  await clearSyncTables();
  await clearF2Tables();
  captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("replayRaw: F2 endpoints", () => {
  it("rebuilds a clan snapshot, member snapshots and a race snapshot once each", async () => {
    for (const n of [0, 1]) await addMember(memberTag(n));
    await keep("clan", CLAN_TAG, clanText);
    await keep("members", CLAN_TAG, memberList(2));
    await keep("currentriverrace", CLAN_TAG, colosseumText);
    await replayAllTwice();
    expect(await count("clan_snapshot", `taken_at = '${FETCHED}'`)).toBe(1);
    expect(await count("member_snapshot", `taken_at = '${FETCHED}'`)).toBe(2);
    expect(await count("race_snapshot", `taken_at = '${FETCHED}'`)).toBe(1);
    expect(await count("race_clan")).toBe(4);
  });

  it("stores a clanmate's battles from their kept log once, from the member's point of view", async () => {
    await keep("battlelog", MATE_A, memberLog);
    await replayAllTwice();
    expect(await count("battle")).toBe(5);
    expect(await count("battle_player", `role = 'member' AND tag = '${MATE_A}'`)).toBe(4);
    expect(await count("battle_player", `role = 'owner'`)).toBe(1);
  });

  it("never changes membership from an old list (US3 AS 5)", async () => {
    await addMember(OWNER_TAG);
    await addMember(memberTag(0));
    await addMember(memberTag(1), "2026-12-10T12:30:00.000Z");
    // The old list holds member 1 (since left), member 2 (whose data was deleted) and lacks member 0.
    await keep("members", CLAN_TAG, memberList(3, { skip: [0] }));
    await replayAllTwice();
    const rows = await env.DB.prepare("SELECT tag, left_at FROM clan_member ORDER BY tag").all<{
      tag: string;
      left_at: string | null;
    }>();
    expect(rows.results).toEqual(
      [
        { tag: OWNER_TAG, left_at: null },
        { tag: memberTag(0), left_at: null },
        { tag: memberTag(1), left_at: "2026-12-10T12:30:00.000Z" },
      ].sort((a, b) => (a.tag < b.tag ? -1 : 1)),
    );
    expect(await count("member_snapshot", `tag = '${memberTag(2)}'`)).toBe(0);
    expect(await count("member_snapshot", `tag = '${memberTag(1)}'`)).toBe(1);
  });
});

describe("replayQuarantine: a clanmate's log", () => {
  it("stores a quarantined member log once it validates, from the member's point of view", async () => {
    await quarantine(env.DB, {
      endpoint: "battlelog",
      tag: MATE_A,
      fetchedAt: FETCHED,
      raw: memberLog,
      issues: [{ path: [0], code: "invalid_type" }],
    });
    const result = await replayQuarantine(env.DB, deps);
    expect(result).toMatchObject({ replayed: true, battlesNew: 5 });
    expect(await replayQuarantine(env.DB, deps)).toBeNull();
    expect(await count("battle")).toBe(5);
  });

  it("leaves a still-invalid F2 response pending", async () => {
    await quarantine(env.DB, {
      endpoint: "members",
      tag: CLAN_TAG,
      fetchedAt: FETCHED,
      raw: invalidLog,
      issues: [{ path: [], code: "invalid_type" }],
    });
    expect(await replayQuarantine(env.DB, deps)).toMatchObject({ replayed: false });
    expect(await count("quarantined_response", "status = 'pending'")).toBe(1);
  });

  it("replays a quarantined member list as snapshots for known members only", async () => {
    await addMember(OWNER_TAG);
    await quarantine(env.DB, {
      endpoint: "members",
      tag: CLAN_TAG,
      fetchedAt: FETCHED,
      raw: membersText,
      issues: [{ path: [], code: "invalid_type" }],
    });
    await replayQuarantine(env.DB, deps);
    expect(await count("member_snapshot")).toBe(1);
    expect(await count("clan_member")).toBe(1);
  });
});
