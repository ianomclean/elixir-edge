import { describe, expect, it } from "vitest";
import { parseClaim } from "../../src/deck-doctor/claims";
import { counted } from "../support/doctor";

const DECK = "1-2-3-4-5-6-7-8";
const [HOG, KNIGHT] = [26000021, 26000000];
const war = counted({ levelGap: -4, mode: "war", opponentCards: [HOG] });
const other = counted({ mode: "other", deck: "1-2-3-4-5-6-7-9", opponentCards: [KNIGHT] });
const uncounted = { row: 0, time: "2026-01-01T00:00:00.000Z", result: "win" } as const;
const battles = { played: [other, war, uncounted], counted: [other, war] };

const select = (name: string, deck: string | null = null) =>
  parseClaim(name, deck)?.select(battles);

describe("parseClaim (FR-023)", () => {
  it.each([
    ["battles", [other, war]],
    ["mode:war", [war]],
    ["mode:other", [other]],
    ["mode:ladder_pol", []],
    [`card:${String(KNIGHT)}`, [other]],
    [`archetype:${String(HOG)}`, [war]],
    ["archetype:none", [other]],
    ["level:under", [war]],
    ["level:even", [other]],
    ["level:over", []],
  ])("%s selects its battles, in order", (name, expected) => {
    expect(select(name)).toEqual(expected);
  });

  it("selects only one deck's battles", () => {
    expect(select("battles", DECK)).toEqual([war]);
    expect(select("mode:other", DECK)).toEqual([]);
  });

  it.each([
    ["time", [other, war, uncounted]],
    ["hour:0", [uncounted]],
    ["hour:23", []],
    ["session:long", []],
    ["tilt", []],
  ])("%s covers every battle played", (name, expected) => {
    expect(select(name)).toEqual(expected);
  });

  it("has no time pattern for one deck (FR-003)", () => {
    for (const name of ["time", "hour:0", "session:short", "tilt"]) {
      expect(parseClaim(name, null), name).not.toBeNull();
      expect(parseClaim(name, DECK), name).toBeNull();
    }
  });

  it("knows the card a claim is about", () => {
    expect(parseClaim(`card:${String(HOG)}`, null)?.cardId).toBe(HOG);
    expect(parseClaim(`archetype:${String(HOG)}`, null)?.cardId).toBe(HOG);
    expect(parseClaim("archetype:none", null)?.cardId).toBeNull();
    expect(parseClaim("battles", null)?.cardId).toBeNull();
  });

  it.each([
    "",
    "battles:",
    "battles:1",
    "mode",
    "mode:",
    "mode:x",
    "card",
    "card:x",
    "card:1x",
    "card:-1",
    "card:1234567890",
    "card:1:2",
    "archetype:x",
    "archetype",
    "nemesis:1",
    "time:1",
    "tilt:3",
    "hour",
    "hour:24",
    "hour:07",
    "hour:-1",
    "session",
    "session:x",
    "level:x",
    "level",
    "constructor:1",
  ])("refuses %j", (name) => {
    expect(parseClaim(name, null)).toBeNull();
  });

  it("refuses something that isn't a deck", () => {
    expect(parseClaim("battles", "x")).toBeNull();
    expect(parseClaim("battles", "")).toBeNull();
  });
});
