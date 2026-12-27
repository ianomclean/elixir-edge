import { describe, expect, it } from "vitest";
import { parseClaim } from "../../src/deck-doctor/claims";
import { counted } from "../support/doctor";

const DECK = "1-2-3-4-5-6-7-8";
const OTHER_DECK = "1-2-3-4-5-6-7-9";
const won = counted({ result: "win" });
const lost = counted({ result: "loss" });
const lostWithOther = counted({ result: "loss", deck: OTHER_DECK });
const drawn = counted({ result: "draw" });
// Played, but not one deck a side, so no claim about counted battles covers it.
const uncounted = { row: 0, time: "2026-01-01T00:00:00.000Z", result: "loss" } as const;
const all = [drawn, lostWithOther, lost, won];
const battles = { played: [...all, uncounted], counted: all };

const select = (name: string, deck: string | null = null) =>
  parseClaim(name, deck)?.select(battles);

describe("result claims", () => {
  it("select the counted battles with that result, in order", () => {
    expect(select("result:win")).toEqual([won]);
    expect(select("result:loss")).toEqual([lostWithOther, lost]);
    expect(select("result:draw")).toEqual([drawn]);
  });

  it("select only one deck's battles", () => {
    expect(select("result:loss", DECK)).toEqual([lost]);
    expect(select("result:win", OTHER_DECK)).toEqual([]);
  });

  it("are about no card", () => {
    expect(parseClaim("result:loss", null)?.cardId).toBeNull();
  });

  it.each(["result", "result:", "result:x", "result:Win", "result:win:1", "result:constructor"])(
    "refuse %j",
    (name) => {
      expect(parseClaim(name, null)).toBeNull();
    },
  );

  it("leave the other claims as they were", () => {
    expect(select("battles")).toEqual(all);
    expect(parseClaim("mode:x", null)).toBeNull();
  });
});
