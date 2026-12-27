import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Suggestions } from "@/lib/deck-doctor";
import { DECK, DECK_PATH, deckViewBody, openApp, overviewBody, panel } from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const BALLOON =
  "Your deck has 1 card that hits air, and you lose 70% to Balloon (n=10) vs 50% overall (n=20). Consider swapping Knight for Archers.";
const TILT =
  "With any deck, you lose 80% straight after 3 or more losses in a row (n=10) vs 50% overall (n=40). Consider a break after a losing run.";
const suggestions: Suggestions = {
  battles: 20,
  claim: "battles",
  items: [
    {
      text: BALLOON,
      evidence: [
        { label: "Battles against Balloon", claim: "card:26000006", scope: "deck", battles: 10 },
        { label: "Battles with this deck", claim: "battles", scope: "deck", battles: 20 },
      ],
    },
    {
      text: TILT,
      evidence: [{ label: "Battles after a losing run", claim: "tilt", scope: "all", battles: 10 }],
    },
  ],
};

describe("suggestions (FR-013, FR-023)", () => {
  it("US6 AS1: shows each as sent, linked to the battles behind it", async () => {
    await openApp(DECK_PATH, deckViewBody({ suggestions }));
    const shown = panel("Suggestions");
    expect(shown.getAllByRole("listitem")).toHaveLength(2);
    expect(shown.getByText(BALLOON)).toBeTruthy();
    expect(shown.getByText(TILT)).toBeTruthy();
    const links = shown.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["Battles against Balloon, n=10", `/deck-doctor/battles?claim=card%3A26000006&deck=${DECK}`],
      ["Battles with this deck, n=20", `/deck-doctor/battles?claim=battles&deck=${DECK}`],
      // A losing run is over every deck.
      ["Battles after a losing run, n=10", "/deck-doctor/battles?claim=tilt"],
    ]);
  });

  it("US6 AS5: says no weakness was found, and in how many battles", async () => {
    await openApp(DECK_PATH, deckViewBody());
    expect(panel("Suggestions").text()).toContain(
      "No weakness found in the 9 battles checked (n=9).",
    );
  });

  it("shows for one deck only (FR-003)", async () => {
    await openApp("/deck-doctor", overviewBody());
    expect(() => panel("Suggestions")).toThrow();
  });
});
