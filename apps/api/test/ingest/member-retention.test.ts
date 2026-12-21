import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { runClanSync } from "../../src/ingest/clan-sync";
import { InvalidTagError } from "../../src/ingest/client";
import { keepRaw, quarantine } from "../../src/ingest/raw-store";
import { runRetention } from "../../src/ingest/retention";
import {
  CLAN_TAG,
  clanBody,
  clearF2Tables,
  memberList,
  memberTag,
  OWNER_TAG,
  routeApi,
} from "../support/f2";
import { captureLogs, clearSyncTables, count, syncEnv } from "../support/sync";

// Retention for departed members (US3 AS 2, 3, 5, 9; FR-012, FR-014; research.md R6).
const NOW = new Date("2026-12-16T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const options = { ownerTag: OWNER_TAG };
const DEPARTED = memberTag(1);
const CURRENT = memberTag(2);
const RECENT = memberTag(3); // a former member, left 60 days ago
const STRANGER = "#PQLR0Y"; // never a member

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

async function addMember(tag: string, leftAt: string | null) {
  await run(
    "INSERT INTO clan_member (tag, name, first_seen_at, left_at) VALUES (?, 'Test Player 701', ?, ?)",
    tag,
    daysAgo(400),
    leftAt,
  );
  await run(
    `INSERT INTO member_snapshot (tag, taken_at, role, trophies, donations, last_seen)
     VALUES (?, ?, 'member', 9000, 10, ?)`,
    tag,
    daysAgo(120),
    daysAgo(120),
  );
}

let raceSnapshot = 0;
async function addParticipation(tag: string, takenAt: string) {
  raceSnapshot++;
  await run(
    `INSERT INTO race_snapshot (id, clan_tag, taken_at, period_type, period_index)
     VALUES (?, ?, ?, 'warDay', 3)`,
    raceSnapshot,
    CLAN_TAG,
    takenAt,
  );
  await run(
    `INSERT INTO race_participant (snapshot_id, tag, fame, decks_used_today, decks_used)
     VALUES (?, ?, 800, 4, 12)`,
    raceSnapshot,
    tag,
  );
}

let nextBattle = 0;
/** A battle stored `storedDaysAgo` days ago, with players as [role, tag]. */
async function addBattle(storedDaysAgo: number, players: [string, string][]) {
  const id = (nextBattle++).toString(16).padStart(64, "b");
  await run(
    `INSERT INTO battle (battle_id, battle_time, stored_at, type, game_mode_id, game_mode_name,
       mode_class, owner_crowns, opponent_crowns, result)
     VALUES (?, ?, ?, 'PvP', 72000006, 'Ladder', 'ladder_pol', 2, 1, 'win')`,
    id,
    daysAgo(storedDaysAgo),
    daysAgo(storedDaysAgo),
  );
  for (const [i, [role, tag]] of players.entries()) {
    await run(
      `INSERT INTO battle_player (battle_id, role, position, tag, starting_trophies, trophy_change, cards)
       VALUES (?, ?, ?, ?, 9000, 30, '[{"id":26000000}]')`,
      id,
      role,
      i,
      tag,
    );
  }
  return id;
}

async function battleRows(id: string) {
  const battle = await env.DB.prepare("SELECT * FROM battle WHERE battle_id = ?").bind(id).first();
  const { results } = await env.DB.prepare(
    "SELECT * FROM battle_player WHERE battle_id = ? ORDER BY position",
  )
    .bind(id)
    .all();
  return { battle, players: results };
}
const tagsOf = async (id: string) => (await battleRows(id)).players.map((p) => p.tag);

beforeEach(async () => {
  await clearSyncTables();
  await clearF2Tables();
  raceSnapshot = 0;
});

describe("runRetention: a member who left (US3 AS 2)", () => {
  beforeEach(async () => {
    await addMember(OWNER_TAG, null);
    await addMember(CURRENT, null);
    await addMember(RECENT, daysAgo(60));
    await addParticipation(DEPARTED, daysAgo(100));
  });

  it("keeps everything 89 days after they left", async () => {
    await addMember(DEPARTED, daysAgo(89));
    await runRetention(env.DB, NOW, options);
    expect(await count("clan_member", `tag = '${DEPARTED}'`)).toBe(1);
    expect(await count("member_snapshot", `tag = '${DEPARTED}'`)).toBe(1);
    expect(await count("race_participant", `tag = '${DEPARTED}'`)).toBe(1);
  });

  it("deletes their member record, snapshots and race participation after 91 days", async () => {
    await addMember(DEPARTED, daysAgo(91));
    const result = await runRetention(env.DB, NOW, options);
    expect(result.membersDeleted).toBe(1);
    expect(await count("clan_member", `tag = '${DEPARTED}'`)).toBe(0);
    expect(await count("member_snapshot", `tag = '${DEPARTED}'`)).toBe(0);
    expect(await count("race_participant", `tag = '${DEPARTED}'`)).toBe(0);
    // Everyone else's data stays.
    expect(await count("clan_member")).toBe(3);
    expect(await count("member_snapshot")).toBe(3);
  });

  it("never deletes the owner's data, even with a leave time", async () => {
    await run("UPDATE clan_member SET left_at = ? WHERE tag = ?", daysAgo(200), OWNER_TAG);
    await runRetention(env.DB, NOW, options);
    expect(await count("clan_member", `tag = '${OWNER_TAG}'`)).toBe(1);
    expect(await count("member_snapshot", `tag = '${OWNER_TAG}'`)).toBe(1);
  });

  it("requires the owner's tag: without a valid one it refuses to run and deletes nothing", async () => {
    await addMember(DEPARTED, daysAgo(91));
    await keepRaw(env.DB, { endpoint: "clan", tag: CLAN_TAG, fetchedAt: daysAgo(31), raw: "{}" });
    // @ts-expect-error ownerTag is required, so the 90-day deletion can't be skipped silently.
    await expect(runRetention(env.DB, NOW)).rejects.toThrow();
    // @ts-expect-error the same with an options object that leaves it out.
    await expect(runRetention(env.DB, NOW, {})).rejects.toThrow();
    await expect(runRetention(env.DB, NOW, { ownerTag: "" })).rejects.toThrow(InvalidTagError);
    expect(await count("clan_member", `tag = '${DEPARTED}'`)).toBe(1);
    expect(await count("raw_response")).toBe(1);
  });
});

describe("runRetention: a departed member's battles (US3 AS 3; FR-012, FR-014)", () => {
  beforeEach(async () => {
    await addMember(OWNER_TAG, null);
    await addMember(CURRENT, null);
    await addMember(RECENT, daysAgo(60));
    await addMember(DEPARTED, daysAgo(91));
  });

  it.each([
    [
      "the owner",
      [
        ["owner", OWNER_TAG],
        ["opponent", DEPARTED],
      ],
    ],
    [
      "a current member",
      [
        ["member", DEPARTED],
        ["opponent", CURRENT],
      ],
    ],
    [
      "a former member within their 90 days",
      [
        ["member", RECENT],
        ["opponent", DEPARTED],
      ],
    ],
  ] as [string, [string, string][]][])(
    "keeps a battle that %s also played, removing only the departed tag",
    async (_name, players) => {
      const id = await addBattle(10, players);
      const before = await battleRows(id);
      await runRetention(env.DB, NOW, options);
      const after = await battleRows(id);
      expect(after.battle).toEqual(before.battle);
      expect(after.players.map((p) => p.tag)).toEqual(
        players.map(([, tag]) => (tag === DEPARTED ? null : tag)),
      );
      const withoutTag = (rows: Record<string, unknown>[]) =>
        rows.map((row) => ({ ...row, tag: undefined }));
      expect(withoutTag(after.players)).toEqual(withoutTag(before.players));
    },
  );

  it("deletes whole a battle against a player who was never a member, even within F1's window", async () => {
    const id = await addBattle(10, [
      ["member", DEPARTED],
      ["opponent", STRANGER],
    ]);
    const result = await runRetention(env.DB, NOW, options);
    expect(result.battlesDeleted).toBe(1);
    expect(await battleRows(id)).toEqual({ battle: null, players: [] });
  });

  it("deletes whole a battle between two members who both left over 90 days ago", async () => {
    const other = memberTag(4);
    await addMember(other, daysAgo(120));
    const id = await addBattle(50, [
      ["member", DEPARTED],
      ["opponent", other],
    ]);
    await runRetention(env.DB, NOW, options);
    expect(await count("battle", `battle_id = '${id}'`)).toBe(0);
  });

  it("leaves no trace of the departed tag anywhere (SC-004)", async () => {
    await addBattle(10, [
      ["owner", OWNER_TAG],
      ["opponent", DEPARTED],
    ]);
    await addBattle(10, [
      ["member", DEPARTED],
      ["opponent", STRANGER],
    ]);
    await addParticipation(DEPARTED, daysAgo(5));
    await runRetention(env.DB, NOW, options);
    for (const table of ["battle_player", "member_snapshot", "race_participant", "clan_member"]) {
      expect(await count(table, `tag = '${DEPARTED}'`)).toBe(0);
    }
  });

  it("is idempotent", async () => {
    await addBattle(10, [
      ["member", DEPARTED],
      ["opponent", STRANGER],
    ]);
    await runRetention(env.DB, NOW, options);
    expect(await runRetention(env.DB, NOW, options)).toMatchObject({
      membersDeleted: 0,
      battlesDeleted: 0,
      tagsRemoved: 0,
    });
  });
});

describe("runRetention: tags and participation of current members and never-members", () => {
  beforeEach(async () => {
    await addMember(OWNER_TAG, null);
    await addMember(CURRENT, null);
  });

  it("keeps a current member's tag in a battle stored over 90 days ago, removing a never-member's (FR-012)", async () => {
    const id = await addBattle(91, [
      ["member", CURRENT],
      ["opponent", STRANGER],
    ]);
    await runRetention(env.DB, NOW, options);
    expect(await tagsOf(id)).toEqual([CURRENT, null]);
  });

  it("keeps a former member's tag while within their 90 days", async () => {
    await addMember(RECENT, daysAgo(60));
    const id = await addBattle(200, [
      ["owner", OWNER_TAG],
      ["opponent", RECENT],
    ]);
    await runRetention(env.DB, NOW, options);
    expect(await tagsOf(id)).toEqual([OWNER_TAG, RECENT]);
  });

  it("deletes a never-member's race participation 90 days after the snapshot, keeping members'", async () => {
    await addParticipation(STRANGER, daysAgo(91));
    await addParticipation("#PQLR0P", daysAgo(89));
    await addParticipation(CURRENT, daysAgo(300));
    const result = await runRetention(env.DB, NOW, options);
    expect(result.participantsDeleted).toBe(1);
    const { results } = await env.DB.prepare("SELECT tag FROM race_participant ORDER BY tag").all();
    expect(results).toEqual(
      [{ tag: "#PQLR0P" }, { tag: CURRENT }].sort((a, b) => (a.tag < b.tag ? -1 : 1)),
    );
  });
});

describe("runRetention: raw and quarantined F2 responses (US3 AS 9)", () => {
  it("deletes every one fetched more than 30 days ago", async () => {
    const issues = [{ path: [0], code: "invalid_type" }];
    for (const endpoint of ["clan", "members", "currentriverrace", "riverracelog"] as const) {
      await keepRaw(env.DB, { endpoint, tag: CLAN_TAG, fetchedAt: daysAgo(31), raw: "{}" });
      await quarantine(env.DB, {
        endpoint,
        tag: CLAN_TAG,
        fetchedAt: daysAgo(31),
        raw: "x",
        issues,
      });
    }
    await runRetention(env.DB, NOW, options);
    expect(await count("raw_response")).toBe(0);
    expect(await count("quarantined_response")).toBe(0);
  });
});

describe("a deleted player who rejoins (US3 AS 5)", () => {
  it("is a new member and nothing deleted comes back", async () => {
    const sync = (at: Date, list: string) => {
      const { api } = routeApi(
        [
          [/\/members$/, [list]],
          [/\/clans\/[^/]+$/, [clanBody()]],
        ],
        () => at,
      );
      return runClanSync(
        syncEnv({ CR_CLAN_TAG: CLAN_TAG }),
        { kind: "clan-sync", scheduledTime: at.toISOString() },
        { api, now: () => at },
      );
    };
    const joined = new Date(daysAgo(200));
    const left = new Date(daysAgo(100));
    await sync(joined, memberList(2));
    await sync(left, memberList(2, { skip: [1] }));
    await runRetention(env.DB, NOW, options);
    expect(await count("member_snapshot", `tag = '${DEPARTED}'`)).toBe(0);

    await sync(NOW, memberList(2));
    const row = await env.DB.prepare("SELECT first_seen_at, left_at FROM clan_member WHERE tag = ?")
      .bind(DEPARTED)
      .first();
    expect(row).toEqual({ first_seen_at: NOW.toISOString(), left_at: null });
    expect(await count("member_snapshot", `tag = '${DEPARTED}'`)).toBe(1);
  });
});

describe("retention logs", () => {
  it("logs counts only, never a tag", async () => {
    await addMember(OWNER_TAG, null);
    await addMember(DEPARTED, daysAgo(91));
    const logs = captureLogs();
    await runRetention(env.DB, NOW, options);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "retention.run", membersDeleted: 1 }),
    );
    expect(logs.text()).not.toMatch(/PQL|Test Player/);
  });
});
