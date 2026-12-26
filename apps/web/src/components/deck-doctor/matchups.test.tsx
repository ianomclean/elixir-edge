import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Overview } from "@/lib/deck-doctor";
import { DECK_PATH, deckViewBody, openApp, overviewBody, panel } from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const CARDS = "Cards you lose to";
const ARCHETYPES = "Archetypes you face";
const MEGA_KNIGHT = { id: 26000055, name: "Mega Knight" };
const overall = { lossPercent: 48, battles: 50, claim: "battles" };
const cards: Overview["cardsYouLoseTo"] = {
  status: "ok",
  overall,
  cards: [{ card: MEGA_KNIGHT, lossPercent: 71, battles: 14, claim: "card:26000055" }],
  unjudged: { cards: 3, mostBattles: 5, needed: 6 },
};

describe("cards you lose to (FR-008)", () => {
  it("US2 AS1: shows both rates, each with its n", async () => {
    await openApp("/deck-doctor", overviewBody({ cardsYouLoseTo: cards }));
    expect(panel(CARDS).getByRole("listitem").textContent).toBe(
      "You lose 71% when they have Mega Knight (n=14) vs 48% overall (n=50)",
    );
  });

  it("US2 AS2: says how many cards there are too few battles to judge", async () => {
    await openApp("/deck-doctor", overviewBody({ cardsYouLoseTo: cards }));
    expect(panel(CARDS).text()).toContain(
      "3 other cards have been met too few times to judge: at most 5 of the 6 battles needed.",
    );
  });

  it("says how many battles are needed before any card can be judged (FR-006)", async () => {
    await openApp(
      "/deck-doctor",
      overviewBody({ cardsYouLoseTo: { status: "too_few", battles: 5, needed: 6 } }),
    );
    expect(panel(CARDS).text()).toContain("5 of the 6 battles needed");
    expect(panel(CARDS).text()).not.toMatch(/%|n=/);
  });

  it("says when no card is above the overall rate, as when every battle was lost", async () => {
    await openApp("/deck-doctor", overviewBody({ cardsYouLoseTo: { ...cards, cards: [] } }));
    expect(panel(CARDS).text()).toContain("No card is above your loss rate of 48% overall (n=50).");
  });
});

describe("archetypes (FR-009)", () => {
  it("US2 AS4: shows a rate with its n, and none below the minimum", async () => {
    await openApp(
      DECK_PATH,
      deckViewBody({
        archetypes: [
          {
            status: "ok",
            archetype: { id: 26000021, name: "Hog Rider" },
            winPercent: 25,
            battles: 4,
            claim: "archetype:26000021",
          },
          { status: "ok", archetype: null, winPercent: 60, battles: 5, claim: "archetype:none" },
          { status: "too_few", archetype: { id: 1, name: null }, battles: 3, needed: 4 },
        ],
      }),
    );
    const items = panel(ARCHETYPES)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(items).toEqual([
      "Hog Rider: 25% won, n=4",
      "No listed win condition: 60% won, n=5",
      "unknown card: 3 of the 4 battles needed",
    ]);
  });

  it("says how many are needed before the first battle", async () => {
    await openApp("/deck-doctor", overviewBody());
    expect(panel(ARCHETYPES).text()).toContain("0 of the 4 battles needed");
  });
});
