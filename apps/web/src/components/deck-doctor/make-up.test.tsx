import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Coverage, ElixirComparison } from "@/lib/deck-doctor";
import { DECK_PATH, deckViewBody, openApp, panel, shownText } from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const COVERAGE = "What your deck covers";
const HOG = { id: 26000021, name: "Hog Rider" };
const coverage: Coverage = {
  battles: 9,
  claim: "battles",
  unclassified: [],
  items: [
    { item: "hitsAir", status: "gap", have: 1, need: 2, cards: [{ id: 1, name: "Archers" }] },
    { item: "smallSpell", status: "met", have: 1, need: 1, cards: [{ id: 2, name: "The Log" }] },
    { item: "secondSpell", status: "gap", have: 0, need: 1, cards: [] },
    { item: "winCondition", status: "met", have: 1, need: 1, cards: [HOG] },
    { item: "tankKiller", status: "unknown", have: 0, need: 1, cards: [] },
    { item: "building", status: "optional", have: 0, need: 1, cards: [] },
  ],
};
const elixir = (changes: Partial<ElixirComparison>): ElixirComparison => ({
  ...deckViewBody().elixir,
  average: 2.6,
  sample: { sampledAt: "2026-12-10T07:15:00.000Z", outOfDate: false },
  topPlayers: [{ card: HOG, decks: 12, average: 3.1 }],
  ...changes,
});

describe("coverage (FR-010, FR-015)", () => {
  it("US4 AS1 to AS4: says what is met, what is a gap and what is optional, with n", async () => {
    await openApp(DECK_PATH, deckViewBody({ coverage }));
    expect(panel(COVERAGE).getAllByRole("listitem").map(shownText)).toEqual([
      "Cards that hit air: Gap, 1 of 2 (Archers)",
      "Small spell: Yes, 1 of 1 (The Log)",
      "Big spell or second spell: Gap, 0 of 1",
      "Win condition: Yes, 1 of 1 (Hog Rider)",
      "Tank killer: Can't be checked, 0 of 1",
      "Building (optional): None, and that's fine",
    ]);
    expect(panel(COVERAGE).text()).toContain("Checked on this deck, played in n=9.");
    expect(panel(COVERAGE).text()).not.toContain("Not classified");
  });

  it("names the cards that aren't classified", async () => {
    const unclassified = [
      { id: 3, name: "New Card" },
      { id: 4, name: null },
    ];
    await openApp(DECK_PATH, deckViewBody({ coverage: { ...coverage, unclassified } }));
    expect(panel(COVERAGE).text()).toContain("Not classified: New Card, unknown card.");
  });
});

describe("elixir (FR-010, FR-021)", () => {
  it("US4 AS5: shows 2.6 against 3.1, with n=12 top-player decks and the date", async () => {
    await openApp(DECK_PATH, deckViewBody({ elixir: elixir({}) }));
    expect(panel("Elixir").text()).toContain("Average elixir 2.6, n=9");
    expect(panel("Elixir").text()).toContain(
      "Hog Rider: top players average 3.1, n=12 top-player decks",
    );
    expect(panel("Elixir").text()).toContain("from 10 December 2026.");
    expect(panel("Elixir").text()).not.toContain("Out of date");
  });

  it("US4 AS6: says there are no top-player decks to compare", async () => {
    const topPlayers = [{ card: HOG, decks: 0 as const }];
    await openApp(DECK_PATH, deckViewBody({ elixir: elixir({ sample: null, topPlayers }) }));
    expect(panel("Elixir").text()).toContain("Average elixir 2.6, n=9");
    expect(panel("Elixir").text()).toContain("Hog Rider: no top-player decks to compare");
  });

  it("marks an old sample out of date", async () => {
    const sample = { sampledAt: "2026-12-01T07:15:00.000Z", outOfDate: true };
    await openApp(DECK_PATH, deckViewBody({ elixir: elixir({ sample }) }));
    expect(panel("Elixir").text()).toContain("from 1 December 2026. Out of date.");
  });

  it("compares nothing for a deck with no win condition", async () => {
    await openApp(DECK_PATH, deckViewBody({ elixir: elixir({ topPlayers: [] }) }));
    expect(panel("Elixir").text()).toContain("No win condition to compare");
    expect(panel("Elixir").text()).not.toContain("December");
  });
});
