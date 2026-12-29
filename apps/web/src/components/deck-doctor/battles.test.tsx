import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Evidence, LevelledCard } from "@/lib/deck-doctor";
import { cardsOf, DECK, openApp, region, shown } from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const HOG: LevelledCard = { ...shown(26000021, "Hog Rider", 4), slot: "hero", level: 12 };
const PATH = "/deck-doctor/battles?claim=card:26000021";

const evidence = (changes: Partial<Evidence> = {}): Evidence => ({
  claim: "card:26000021",
  card: shown(26000021, "Hog Rider", 4),
  deck: null,
  mode: null,
  total: 1,
  page: 1,
  pages: 1,
  battles: [
    {
      time: "2026-07-01T23:30:00.000Z",
      mode: "war",
      result: "loss",
      ownCrowns: 0,
      opponentCrowns: 2,
      own: cardsOf(),
      opponents: [cardsOf(HOG)],
    },
  ],
  ...changes,
});
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

describe("the battles behind a claim (FR-007)", () => {
  it("shows UK time, mode, result, crowns and both decks as pictures", async () => {
    const fetched = await openApp(PATH, evidence());
    expect(fetched.mock.calls[0]?.[0]).toBe("/api/deck-doctor/battles?claim=card%3A26000021");
    const panel = region("Against Hog Rider");
    expect(panel.getByText("1 battle, newest first")).toBeTruthy();
    expect(panel.getByText("Lost 0–2")).toBeTruthy();
    // 23:30 UTC in July is 00:30 the next day in the UK.
    expect(panel.getByText("War · 2 July 2026, 00:30")).toBeTruthy();
    const pictures = (label: string) =>
      within(panel.getByRole("list", { name: label })).getAllByRole("img");
    expect(pictures("Your deck")).toHaveLength(8);
    expect(pictures("Opponent's deck")[0]?.getAttribute("alt")).toBe("Hog Rider (Hero)");
  });

  it("keeps costs and levels behind a tap (FR-004)", async () => {
    await openApp(PATH, evidence());
    expect(screen.queryByText(/level 12/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Opponent's deck: costs and levels" }));
    expect(screen.getByText("Hog Rider (Hero): 4 elixir, level 12")).toBeTruthy();
  });

  it("US1 AS5: keeps to the claim's deck and mode, and pages through all of them", async () => {
    const at = `/deck-doctor/battles?claim=battles&deck=${DECK}&mode=ladder_pol`;
    const fetched = await openApp(
      `${at}&page=2`,
      evidence({
        claim: "battles",
        card: null,
        deck: Array.from({ length: 8 }, (_, i) => ({
          ...shown(i, `Card ${String(i)}`),
          slot: null,
        })),
        mode: "ladder_pol",
        total: 60,
        page: 2,
        pages: 3,
      }),
    );
    expect(fetched.mock.calls[0]?.[0]).toBe(`/api${at}&page=2`);
    const panel = region("Every battle counted");
    expect(panel.getByText("60 battles, newest first · page 2 of 3")).toBeTruthy();
    expect(panel.getByText("With this deck · Ladder or Path of Legends")).toBeTruthy();
    expect(
      within(panel.getByRole("list", { name: "With this deck" })).getAllByRole("img"),
    ).toHaveLength(8);
    expect(href("Newer battles")).toBe(at);
    expect(href("Older battles")).toBe(`${at}&page=3`);
    expect(href("Back to the deck doctor")).toBe("/deck-doctor");
  });

  it("goes back to the war decks from a war deck's battles", async () => {
    await openApp(`/deck-doctor/battles?claim=battles&deck=${DECK}&mode=war`, evidence());
    expect(href("Back to the deck doctor")).toBe("/deck-doctor?tab=war");
  });

  it("offers no other page when there is one", async () => {
    await openApp(PATH, evidence());
    expect(screen.queryByRole("link", { name: /Newer|Older/ })).toBeNull();
  });

  it("says which days a trend point's battles are from", async () => {
    await openApp(
      "/deck-doctor/battles?claim=days:2026-12-10",
      evidence({ claim: "days:2026-12-10", card: null }),
    );
    expect(region("In the 10 days up to 10 December 2026")).toBeTruthy();
  });

  it("says it can't load an unknown claim", async () => {
    await openApp("/deck-doctor/battles?claim=x", { error: "bad_request" }, 400);
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
