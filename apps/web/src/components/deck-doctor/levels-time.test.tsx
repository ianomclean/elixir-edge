import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Levels, TimePattern } from "@/lib/deck-doctor";
import {
  DECK_PATH,
  deckViewBody,
  openApp,
  overviewBody,
  panel,
  shownText,
} from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const LEVELS = "Card levels";
const TIME = "When you play";
const items = (title: string) => panel(title).getAllByRole("listitem").map(shownText);

const levels = (averageGap: number): Levels => ({
  status: "ok",
  battles: 10,
  claim: "battles",
  averageGap,
  groups: [
    { group: "under", wins: 2, losses: 4, draws: 0, battles: 6, claim: "level:under" },
    { group: "even", wins: 0, losses: 0, draws: 0, battles: 0, claim: "level:even" },
    { group: "over", wins: 1, losses: 1, draws: 2, battles: 4, claim: "level:over" },
  ],
});

const time = (tilt: Extract<TimePattern, { status: "ok" }>["tilt"]): TimePattern => ({
  status: "ok",
  battles: 20,
  claim: "time",
  hours: [
    { hour: 8, status: "too_few", battles: 2, needed: 5 },
    { hour: 20, status: "ok", winPercent: 67, battles: 6, claim: "hour:20" },
  ],
  sessions: [
    { session: "short", status: "ok", winPercent: 50, battles: 14, claim: "session:short" },
    { session: "medium", status: "ok", winPercent: 40, battles: 5, claim: "session:medium" },
    { session: "long", status: "too_few", battles: 1, needed: 5 },
  ],
  overall: { lossPercent: 45, battles: 20, claim: "time" },
  tilt,
});

describe("card levels (FR-011)", () => {
  it("US5 AS1: says how many battles are needed, with no difference", async () => {
    await openApp(
      "/deck-doctor",
      overviewBody({ levels: { status: "too_few", battles: 9, needed: 10 } }),
    );
    expect(panel(LEVELS).text()).toContain("9 of the 10 battles needed");
    expect(panel(LEVELS).text()).not.toMatch(/average|n=/);
  });

  it("US5 AS2: shows counts with n, on both views", async () => {
    const expected = [
      "Your cards lower: 2 wins, 4 losses, n=6",
      "About even: no battles",
      "Your cards higher: 1 win, 1 loss, 2 draws, n=4",
    ];
    await openApp("/deck-doctor", overviewBody({ levels: levels(-0.7) }));
    expect(items(LEVELS)).toEqual(expected);
    cleanup();
    await openApp(DECK_PATH, deckViewBody({ levels: levels(-0.7) }));
    expect(items(LEVELS)).toEqual(expected);
  });

  it.each([
    [-0.7, "0.7 levels below your opponents', n=10"],
    [1.25, "1.3 levels above your opponents', n=10"],
    [-0.04, "about the same level as your opponents', n=10"],
  ])("puts an average of %d in words", async (gap, words) => {
    await openApp("/deck-doctor", overviewBody({ levels: levels(gap) }));
    expect(panel(LEVELS).text()).toContain(`On average your cards are ${words}`);
  });
});

describe("the time pattern (FR-012)", () => {
  it("US5 AS4: says how many battles are needed, with no rate", async () => {
    await openApp(
      "/deck-doctor",
      overviewBody({ time: { status: "too_few", battles: 19, needed: 20 } }),
    );
    expect(panel(TIME).text()).toContain("19 of the 20 battles needed");
    expect(panel(TIME).text()).not.toMatch(/%|n=/);
  });

  it("US5 AS5, AS6: shows each rate with n, and none for an hour with 2 battles", async () => {
    const tilt = { status: "ok", lossPercent: 80, battles: 5, claim: "tilt" } as const;
    await openApp("/deck-doctor", overviewBody({ time: time(tilt) }));
    expect(items(TIME)).toEqual([
      "08:00 to 09:00: 2 of the 5 battles needed",
      "20:00 to 21:00: 67% won, n=6",
      "1 to 3 battles: 50% won, n=14",
      "4 to 6 battles: 40% won, n=5",
      "7 or more battles: 1 of the 5 battles needed",
    ]);
    expect(panel(TIME).text()).toContain("You lose 80% (n=5) vs 45% overall (n=20)");
  });

  it("shows no loss rate after a losing run below its minimum", async () => {
    const tilt = { status: "too_few", battles: 4, needed: 5 } as const;
    await openApp("/deck-doctor", overviewBody({ time: time(tilt) }));
    expect(panel(TIME).text()).toContain("4 of the 5 battles needed");
    expect(panel(TIME).text()).not.toContain("You lose");
  });

  it("shows for all decks only (FR-003)", async () => {
    await openApp(DECK_PATH, deckViewBody());
    expect(() => panel(TIME)).toThrow();
  });
});
