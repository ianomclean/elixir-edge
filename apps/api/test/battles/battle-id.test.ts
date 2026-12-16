import { describe, expect, it } from "vitest";
import {
  battleTimeToIso,
  computeBattleId,
  importBattleIdKey,
  MissingBattleIdKeyError,
} from "../../src/battles/battle-id";

// Runs in workerd (pnpm test) and in plain Node (Stryker), so it reads no Worker bindings.
const KEY = "test-battle-id-key-not-a-secret";

// Test vectors computed once, independently of the implementation, with Node's crypto:
//   createHmac("sha256", KEY).update(message).digest("hex")
const VECTOR_1V1 = {
  battleTime: "20261204T093732.819Z",
  tags: ["#PQL00000", "#PQL00008"],
  message: "v1|2026-12-04T09:37:32.819Z|#PQL00000,#PQL00008",
  id: "447928189a4afbff5ef428dce11a11e125124cc77707fa72ea3db155c4429395",
  // createHash("sha256").update(message).digest("hex"): the unkeyed hash must never match.
  plainSha256: "5625904f955e497b3abb6b01a6c8adf82f1ab9eccb242645ed20e709b113f923",
};
const VECTOR_2V2 = {
  battleTime: "20261210T052000.000Z",
  tags: ["#PQL00000", "#PQLY02", "#PQLY0J", "#PQLY0C"],
  message: "v1|2026-12-10T05:20:00.000Z|#PQL00000,#PQLY02,#PQLY0C,#PQLY0J",
  id: "85a9841993a8f7ca8e9a71e8949e040e7c2a34d0e81cbd6e8f4304c6ece94ae1",
};

const key = () => importBattleIdKey({ BATTLE_ID_KEY: KEY });

describe("battleTimeToIso", () => {
  it("rewrites the API battle time as ISO-8601", () => {
    expect(battleTimeToIso("20261204T093732.819Z")).toBe("2026-12-04T09:37:32.819Z");
  });

  it.each(["2026-12-04T09:37:32.819Z", "20261204T093732Z", "x20261204T093732.819Z", ""])(
    "rejects %j",
    (value) => {
      expect(() => battleTimeToIso(value)).toThrow(/battle time/);
    },
  );
});

describe("computeBattleId", () => {
  it("matches the recorded 1v1 HMAC-SHA-256 test vector", async () => {
    expect(await computeBattleId(await key(), VECTOR_1V1.battleTime, VECTOR_1V1.tags)).toBe(
      VECTOR_1V1.id,
    );
  });

  it("matches the recorded 2v2 test vector, covering all four tags", async () => {
    expect(await computeBattleId(await key(), VECTOR_2V2.battleTime, VECTOR_2V2.tags)).toBe(
      VECTOR_2V2.id,
    );
  });

  it("is 64 lowercase hex characters", async () => {
    const id = await computeBattleId(await key(), VECTOR_1V1.battleTime, VECTOR_1V1.tags);
    expect(id).toMatch(/^[0-9a-f]{64}$/);
  });

  it("gives the same ID with the sides swapped (from the opponent's log)", async () => {
    const k = await key();
    const swapped = [...VECTOR_2V2.tags].reverse();
    expect(await computeBattleId(k, VECTOR_2V2.battleTime, swapped)).toBe(VECTOR_2V2.id);
    expect(await computeBattleId(k, VECTOR_1V1.battleTime, ["#PQL00008", "#PQL00000"])).toBe(
      VECTOR_1V1.id,
    );
  });

  it("normalises tags first: lowercase, letter O and a missing # give the same ID", async () => {
    const variants = ["#pql0000o", "PQL0OOO8"];
    expect(await computeBattleId(await key(), VECTOR_1V1.battleTime, variants)).toBe(VECTOR_1V1.id);
  });

  it("differs for a different battle time or a different player", async () => {
    const k = await key();
    const other = await computeBattleId(k, "20261204T093732.818Z", VECTOR_1V1.tags);
    const otherPlayer = await computeBattleId(k, VECTOR_1V1.battleTime, ["#PQL00000", "#PQL00009"]);
    expect(other).not.toBe(VECTOR_1V1.id);
    expect(otherPlayer).not.toBe(VECTOR_1V1.id);
  });

  it("never matches a plain SHA-256 of the message or an HMAC with another key (US1 AS 11)", async () => {
    const plain = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(VECTOR_1V1.message),
    );
    const plainHex = [...new Uint8Array(plain)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    expect(plainHex).toBe(VECTOR_1V1.plainSha256);
    expect(VECTOR_1V1.id).not.toBe(plainHex);

    const otherKey = await importBattleIdKey({ BATTLE_ID_KEY: `${KEY}-2` });
    const withOtherKey = await computeBattleId(otherKey, VECTOR_1V1.battleTime, VECTOR_1V1.tags);
    expect(withOtherKey).toMatch(/^[0-9a-f]{64}$/);
    expect(withOtherKey).not.toBe(VECTOR_1V1.id);
  });

  it("rejects a battle with no tags", async () => {
    await expect(computeBattleId(await key(), VECTOR_1V1.battleTime, [])).rejects.toThrow(/tags/);
  });
});

describe("importBattleIdKey", () => {
  it.each([{}, { BATTLE_ID_KEY: "" }])("throws MissingBattleIdKeyError for %j", async (env) => {
    const err = await importBattleIdKey(env).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MissingBattleIdKeyError);
    expect((err as Error).name).toBe("MissingBattleIdKeyError");
    expect((err as Error).message).toMatch(/BATTLE_ID_KEY/);
  });

  it("returns a non-extractable signing key that never exposes the secret", async () => {
    const k = await key();
    expect(k.extractable).toBe(false);
    expect(k.usages).toEqual(["sign"]);
    expect(JSON.stringify(k)).not.toContain(KEY);
  });
});
