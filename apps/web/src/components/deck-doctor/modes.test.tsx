import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DECK, DECK_PATH, deckViewBody, openApp, panel } from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const items = () =>
  panel("Win rate by mode")
    .getAllByRole("listitem")
    .map((li) => li.textContent);

describe("one deck's view", () => {
  it("loads the deck in the address, with its cards and dates (FR-003)", async () => {
    const fetched = await openApp(DECK_PATH, deckViewBody());
    expect(fetched.mock.calls[0]?.[0]).toBe(`/api/deck-doctor/decks/${DECK}`);
    expect(screen.getByText(/^Card 1, Card 2/)).toBeTruthy();
    expect(screen.getByText(/^9 battles, from 1 December 2026/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to all decks" }).getAttribute("href")).toBe(
      "/deck-doctor",
    );
  });

  it("US1 AS3, AS4: shows a rate with its n, or how many battles a mode needs", async () => {
    await openApp(
      DECK_PATH,
      deckViewBody({
        modes: [
          {
            mode: "ladder_pol",
            status: "ok",
            winPercent: 60,
            battles: 5,
            claim: "mode:ladder_pol",
          },
          { mode: "war", status: "too_few", battles: 4, needed: 5 },
          { mode: "other", status: "too_few", battles: 0, needed: 5 },
        ],
      }),
    );
    expect(items()).toEqual([
      "Ladder or Path of Legends: 60%, n=5",
      "War: 4 of the 5 battles needed",
      "Other modes: 0 of the 5 battles needed",
    ]);
  });
});
