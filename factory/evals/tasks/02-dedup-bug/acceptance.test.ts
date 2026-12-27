import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { computeBattleId, importBattleIdKey } from "../../src/battles/battle-id";
import { storeMemberBattleLog } from "../../src/battles/store";
import { BattleLogSchema } from "../../src/ingest/schemas";
import memberLogB from "../fixtures/battlelog-member-b.json";
import memberLogA from "../fixtures/battlelog-member.json";

const OWNER = "#PQL00000";
const A = { tag: "#PQL00028", log: BattleLogSchema.parse(memberLogA) };
const B = { tag: "#PQL00029", log: BattleLogSchema.parse(memberLogB) };
const key = await importBattleIdKey(env);

const store = ({ tag, log }: typeof A) =>
  storeMemberBattleLog(env.DB, key, OWNER, tag, log, "2026-12-10T13:00:00.000Z");
const stored = async () =>
  (await env.DB.prepare("SELECT count(*) AS n FROM battle").first<{ n: number }>())?.n;

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM battle_player"),
    env.DB.prepare("DELETE FROM battle"),
  ]);
});

describe("a battle between two clanmates", () => {
  it.each([
    ["A's log first", A, B],
    ["B's log first", B, A],
  ])("is stored once with %s", async (_name, first, second) => {
    await store(first);
    // The two logs share one battle.
    expect((await store(second)).new).toBe(second.log.length - 1);
    expect(await stored()).toBe(A.log.length + B.log.length - 1);
  });
});

describe("the battle ID contract", () => {
  // createHmac("sha256", KEY).update("v1|<time>|<sorted tags>").digest("hex")
  const time = "20261210T052000.000Z";
  const tags = ["#PQL00000", "#PQLY02", "#PQLY0C", "#PQLY0J"];
  const id = "85a9841993a8f7ca8e9a71e8949e040e7c2a34d0e81cbd6e8f4304c6ece94ae1";

  it("gives the recorded ID for the players in any order", async () => {
    const contractKey = await importBattleIdKey({
      BATTLE_ID_KEY: "test-battle-id-key-not-a-secret",
    });
    const orders = [tags, tags.toReversed(), [2, 0, 3, 1].map((i) => tags[i] ?? "")];
    for (const order of orders) expect(await computeBattleId(contractKey, time, order)).toBe(id);
  });

  it("puts tags in order after normalising them", async () => {
    const contractKey = await importBattleIdKey({
      BATTLE_ID_KEY: "test-battle-id-key-not-a-secret",
    });
    const written = ["pqly0j", "#PQLYO2", "#pqly0c", "PQLOOOOO"];
    expect(await computeBattleId(contractKey, time, written)).toBe(id);
  });
});
