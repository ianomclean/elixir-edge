import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { War, WarDeckView } from "@/lib/deck-doctor";
import { cardsOf, idea, ideasOf, ladderBody, openApp, region, shown } from "@/test/deck-doctor";

const intoView = vi.fn();
beforeEach(() => {
  // jsdom has no scrolling.
  Element.prototype.scrollIntoView = intoView;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  intoView.mockReset();
  window.history.replaceState(null, "", "/");
});

const NAMES = ["Royal Giant", "Hog Rider", "Golem", "Balloon"];
const ladder = ladderBody().deck;
const warDeck = (number: number, changes: Partial<WarDeckView> = {}): WarDeckView => ({
  number,
  deck: `deck-${String(number)}`,
  cards: cardsOf(),
  winCondition: shown(number, NAMES[number - 1] ?? null),
  elixir: ladder.elixir,
  range: ladder.range,
  winRate: { status: "ok", winPercent: 64, battles: 14, claim: "battles" },
  playedToday: false,
  swaps: ideasOf(),
  ...changes,
});
const warBody = (changes: Partial<War> = {}): War => ({
  generatedAt: "2026-12-10T12:00:00.000Z",
  week: "this",
  decks: [1, 2, 3, 4].map((n) => warDeck(n)),
  shared: [],
  differentCards: 32,
  selected: 1,
  ...changes,
});
const open = (changes: Partial<War> = {}) => openApp("/deck-doctor?tab=war", warBody(changes));
const deckButton = (n: number) =>
  screen.getByRole("button", { name: `Show the fix for deck ${String(n)}` });

describe("the War decks tab (FR-020 to FR-023)", () => {
  it("is one of two tabs, the Ladder deck being the first", async () => {
    const fetched = await open();
    expect(fetched.mock.calls[0]?.[0]).toBe("/api/deck-doctor/war");
    const tabs = within(screen.getByRole("navigation", { name: "Deck doctor" })).getAllByRole(
      "link",
    );
    expect(
      tabs.map((t) => [t.textContent, t.getAttribute("href"), t.getAttribute("aria-current")]),
    ).toEqual([
      ["Ladder deck", "/deck-doctor", null],
      ["War decks", "/deck-doctor?tab=war", "page"],
    ]);
  });

  it("US3 AS1: says no card is in two decks, and counts the different ones", async () => {
    await open();
    expect(screen.getByText("No card is used in two decks · 32 different cards")).toBeTruthy();
    expect(screen.getByText("This week")).toBeTruthy();
    expect(region("Deck 1 · Royal Giant").getByText("64% won")).toBeTruthy();
    expect(region("Deck 4 · Balloon").getAllByRole("img")).toHaveLength(8);
  });

  it("US3 AS2: shows a shared card and its decks", async () => {
    await open({
      shared: [{ card: shown(28000008, "Zap", 2), decks: [1, 3] }],
      differentCards: 31,
    });
    const banner = screen.getByRole("list", { name: "Shared cards" });
    expect(within(banner).getByRole("img", { name: "Zap" })).toBeTruthy();
    expect(banner.textContent).toContain("Zap is in decks 1 and 3");
    expect(screen.getByText(/31 different cards/)).toBeTruthy();
  });

  it("names three decks sharing a card", async () => {
    await open({ shared: [{ card: shown(1, "Zap"), decks: [1, 2, 4] }] });
    expect(screen.getByText("Zap is in decks 1, 2 and 4")).toBeTruthy();
  });

  it("US3 AS3: labels last week's decks", async () => {
    await open({ week: "last" });
    expect(screen.getByText("Last week")).toBeTruthy();
    expect(screen.queryByText("This week")).toBeNull();
  });

  it("US3 AS6: says in words which were played today", async () => {
    await open({ decks: [warDeck(1, { playedToday: true }), warDeck(2)] });
    expect(region("Deck 1 · Royal Giant").getByText("Played today")).toBeTruthy();
    expect(region("Deck 2 · Hog Rider").getByText("Not played yet today")).toBeTruthy();
  });

  it("says once that there is no war today", async () => {
    await open({ decks: [1, 2].map((n) => warDeck(n, { playedToday: null })) });
    expect(screen.getAllByText("No war today")).toHaveLength(1);
    expect(screen.queryByText(/layed/)).toBeNull();
  });

  it("US3 AS9: shows how many battles a deck has below 5, and no rate", async () => {
    await open({ decks: [warDeck(1, { winRate: { status: "too_few", battles: 3, needed: 5 } })] });
    const deck = region("Deck 1 · Royal Giant");
    expect(deck.getByText("3 of 5 battles")).toBeTruthy();
    expect(deck.queryByText(/%/)).toBeNull();
  });

  it("links a win rate to exactly that deck's war battles", async () => {
    await open();
    expect(
      region("Deck 2 · Hog Rider").getByRole("link", { name: "14 battles" }).getAttribute("href"),
    ).toBe("/deck-doctor/battles?claim=battles&deck=deck-2&mode=war");
  });

  it("keeps the dates, costs and levels behind a tap", async () => {
    await open();
    expect(screen.queryByText(/elixir, level/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More about deck 2" }));
    const deck = region("Deck 2 · Hog Rider");
    expect(deck.getByText(/42 battles, from 1 December 2026/)).toBeTruthy();
    expect(deck.getByText("Card 1: 3 elixir, level 14")).toBeTruthy();
  });

  it("says so before the first war battle", async () => {
    await open({ decks: [], differentCards: 0 });
    expect(screen.getByText("No war decks yet")).toBeTruthy();
    expect(screen.queryByText(/different cards/)).toBeNull();
  });
});

describe("its fix (FR-024)", () => {
  const decks = [
    warDeck(1, { swaps: ideasOf(idea("Archers")) }),
    warDeck(2),
    warDeck(3, { swaps: ideasOf(idea("Minions"), idea("Tesla")) }),
  ];

  it("US3 AS10, US3 AS11: opens with the deck the API selected, its card to take out tagged", async () => {
    await open({ decks, selected: 3 });
    expect(region("Fix for deck 3").getByRole("img", { name: "Minions" })).toBeTruthy();
    expect(deckButton(3).getAttribute("aria-pressed")).toBe("true");
    expect(deckButton(1).getAttribute("aria-pressed")).toBe("false");
    expect(region("Deck 3 · Golem").getByText("Swap")).toBeTruthy();
    expect(region("Deck 1 · Royal Giant").queryByText("Swap")).toBeNull();
    expect(intoView).not.toHaveBeenCalled();
  });

  it("US3 AS12: selects another deck instead when it is tapped, and brings its fix into view", async () => {
    await open({ decks, selected: 3 });
    fireEvent.click(screen.getByRole("button", { name: /^Idea 1 of 2/ }));
    fireEvent.click(deckButton(1));
    expect(region("Fix for deck 1").getByRole("img", { name: "Archers" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Fix for deck 3" })).toBeNull();
    expect(deckButton(3).getAttribute("aria-pressed")).toBe("false");
    expect(intoView).toHaveBeenCalledOnce();
    fireEvent.click(deckButton(3));
    expect(region("Fix for deck 3").getByRole("img", { name: "Minions" })).toBeTruthy();
  });

  it("US3 AS8: copies the deck with the swap made", async () => {
    await open({ decks });
    const link = screen.getByRole("link", { name: "Copy deck 1 to Clash Royale" });
    expect(link.getAttribute("href")).toBe(
      "https://link.clashroyale.com/deck/en?deck=26000001;91;92;93;94;95;96;97",
    );
  });

  it("copies the deck as it is, and says so, when there is no swap", async () => {
    await open({ decks, selected: 2 });
    expect(region("Fix for deck 2").getByText(/No swap found/)).toBeTruthy();
    expect(screen.getByText("Copies the deck as it is")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Copy deck 2 to Clash Royale" }).getAttribute("href"),
    ).toContain("deck=90;91;92;");
  });

  it("shows no chips", async () => {
    await open({ decks });
    expect(screen.queryByRole("region", { name: "Deck check" })).toBeNull();
  });
});
