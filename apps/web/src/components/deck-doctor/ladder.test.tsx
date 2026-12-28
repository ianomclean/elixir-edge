import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LadderView } from "@/lib/deck-doctor";
import { cardsOf, DECK, ladderBody, openApp, region, shown } from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const open = (changes: Partial<LadderView> = {}) => openApp("/deck-doctor", ladderBody(changes));
const tap = (name: string | RegExp) => {
  const button = screen.getByRole("button", { name });
  fireEvent.click(button);
  const opened = document.getElementById(button.getAttribute("aria-controls") ?? "");
  if (!opened) throw new Error(`${String(name)} opens nothing`);
  return opened;
};
const BATTLES = `/deck-doctor/battles?claim=`;
const ofLadder = (claim: string) => `${BATTLES}${claim}&deck=${DECK}&mode=ladder_pol`;
const HOG = shown(26000021, "Hog Rider", 4);
const BALLOON = shown(26000006, "Balloon", 5);

describe("the Ladder deck (FR-008)", () => {
  it("US1 AS1: shows its name, how often it was used, and 8 pictures with cost and level", async () => {
    const fetched = await open({ winCondition: HOG, elixir: { average: 2.625, leftOut: [] } });
    expect(fetched.mock.calls[0]?.[0]).toBe("/api/deck-doctor/ladder");
    const deck = region("Hog Rider 2.6");
    expect(deck.getByText("42 of your last 50 ladder battles")).toBeTruthy();
    const cards = within(deck.getByRole("list", { name: "The deck" })).getAllByRole("listitem");
    expect(cards).toHaveLength(8);
    for (const card of cards) {
      expect(within(card).getByRole("img")).toBeTruthy();
      expect(card.textContent).toMatch(/3 elixirLevel 14$/);
    }
  });

  it("names a deck with no win condition so", async () => {
    await open({ winCondition: null });
    expect(region("No win condition 3.0")).toBeTruthy();
  });

  it("says so before the first ladder battle, with no deck or figure", async () => {
    await openApp("/deck-doctor", { ...ladderBody(), deck: null });
    expect(screen.getByText("No ladder battles yet")).toBeTruthy();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("keeps the dates its figures cover behind a tap (FR-006)", async () => {
    await open();
    expect(screen.queryByText(/December 2026/)).toBeNull();
    expect(tap("Which battles count?").textContent).toContain(
      "42 battles, from 1 December 2026 to 9 December 2026",
    );
  });

  it("names cards that aren't stored yet, and shows ? for no cost", async () => {
    const [, ...others] = cardsOf();
    await open({
      cards: [{ ...shown(9, null, null), picture: null, slot: null, level: 1 }, ...others],
    });
    const list = screen.getByRole("list", { name: "The deck" });
    expect(within(list).getByText("unknown card")).toBeTruthy();
    expect(within(list).getByText("?")).toBeTruthy();
  });
});

describe("the three tiles", () => {
  it("US1 AS3: shows the win rate with n, linked to exactly those battles", async () => {
    await open({ winRate: { status: "ok", winPercent: 56, battles: 34, claim: "battles" } });
    expect(screen.getByText("56%")).toBeTruthy();
    expect(screen.getByRole("link", { name: "34 battles" }).getAttribute("href")).toBe(
      ofLadder("battles"),
    );
  });

  it("US1 AS4: shows no win rate below 5 battles, only how many there are", async () => {
    await open({ winRate: { status: "too_few", battles: 4, needed: 5 } });
    expect(screen.getByText("4 of 5 battles")).toBeTruthy();
    expect(screen.queryByText(/%$/)).toBeNull();
  });

  it("opens the comparison with top players from the average elixir (FR-012)", async () => {
    await open({
      elixir: { average: 2.625, leftOut: [] },
      elixirComparison: {
        average: 2.625,
        leftOut: [{ id: 1, name: "Mirror" }],
        battles: 42,
        claim: "battles",
        sample: { sampledAt: "2026-12-08T07:15:00.000Z", outOfDate: true },
        topPlayers: [{ card: HOG, decks: 12, average: 3.1 }],
      },
    });
    const opened = tap(/^Average elixir/).textContent;
    expect(opened).toContain("Your deck: 2.6, 42 battles");
    expect(opened).toContain("Top players' Hog Rider decks: 3.1, 12 decks");
    expect(opened).toContain("8 December 2026");
    expect(opened).toContain("Out of date");
    expect(opened).toContain("Without Mirror: no elixir cost");
  });

  it("US1 AS8: draws the trend with a gap, the least and most battles beside it, and each point as text", async () => {
    await open({
      trend: [
        { day: "2026-12-11", status: "too_few", battles: 4, needed: 5 },
        ...["12", "13", "14"].map((d, i) => ({
          day: `2026-12-${d}`,
          status: "ok" as const,
          winPercent: 40 + 10 * i,
          battles: 5 + i,
          claim: `days:2026-12-${d}`,
        })),
        { day: "2026-12-15", status: "too_few", battles: 3, needed: 5 },
        ...["16", "17", "18", "19", "20"].map((d) => ({
          day: `2026-12-${d}`,
          status: "ok" as const,
          winPercent: 60,
          battles: 34,
          claim: `days:2026-12-${d}`,
        })),
      ],
    });
    const button = screen.getByRole("button", { name: /^Trend/ });
    expect(button.textContent).toContain("last 10 days");
    expect(button.textContent).toContain("5 to 34 battles");
    // Two lines: the gap on the 15th is never drawn over.
    expect(button.querySelectorAll("polyline")).toHaveLength(2);
    expect(button.querySelector("polyline")?.getAttribute("points")?.split(" ")).toHaveLength(3);
    const days = within(tap(/^Trend/)).getAllByRole("listitem");
    expect(days).toHaveLength(10);
    expect(days[0]?.textContent).toBe("11 Dec: 4 of 5 battles");
    expect(days[1]?.textContent).toBe("12 Dec: 40% won, 5 battles");
    expect(days[1]?.querySelector("a")?.getAttribute("href")).toBe(ofLadder("days%3A2026-12-12"));
  });

  it("says how many battles the trend needs when it has no point", async () => {
    await open({
      trend: ladderBody().deck.trend.map(({ day }, i) => ({
        day,
        status: "too_few" as const,
        battles: i === 3 ? 4 : 0,
        needed: 5,
      })),
    });
    const button = screen.getByRole("button", { name: /^Trend/ });
    expect(button.textContent).toContain("4 of 5 battles");
    expect(button.querySelector("polyline")).toBeNull();
  });
});

describe("what beats this deck (FR-010)", () => {
  const beats = (changes: object = {}): Partial<LadderView> => ({
    beats: {
      status: "ok",
      overall: { lossPercent: 50, battles: 34, claim: "battles" },
      cards: [{ card: BALLOON, lossPercent: 70, battles: 10, claim: "card:26000006" }],
      ...changes,
    },
  });

  it("US1 AS5: shows Balloon at 70% with a marker at 50%, its n and link", async () => {
    await open(beats());
    const panel = region("What beats this deck");
    expect(panel.getByText(/your average: 50% lost/)).toBeTruthy();
    expect(panel.getByRole("link", { name: "34 battles" }).getAttribute("href")).toBe(
      ofLadder("battles"),
    );
    const row = within(panel.getByRole("listitem"));
    expect(row.getByRole("img", { name: "Balloon" })).toBeTruthy();
    expect(row.getByText("70% lost")).toBeTruthy();
    expect(row.getByTestId("bar").style.width).toBe("70%");
    expect(row.getByTestId("average").style.left).toBe("50%");
    expect(
      row.getByRole("link", { name: "10 battles · tap to see them" }).getAttribute("href"),
    ).toBe(ofLadder("card%3A26000006"));
  });

  it("keeps a small picture's cost behind a tap (FR-004)", async () => {
    await open(beats());
    expect(tap(/^Balloon/).textContent).toBe("Balloon, 5 elixir");
  });

  it("says when no card is above the average, or none has been met enough", async () => {
    await open(beats({ cards: [] }));
    expect(region("What beats this deck").getByText("No card is above your average")).toBeTruthy();
    cleanup();
    await open({ beats: { status: "too_few", battles: 5, needed: 6 } });
    const panel = region("What beats this deck");
    expect(panel.getByText("5 of 6 battles")).toBeTruthy();
    expect(panel.queryByText(/%/)).toBeNull();
  });
});

describe("the chips (FR-018)", () => {
  it("shows five, each met or a gap in words too, and names the cards behind it", async () => {
    await open();
    const chips = region("Deck check").getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual([
      "✓Win condition: met",
      "✓Small spell: met",
      "✓Big spell (second small spell): met",
      "!Air defence 1 of 2: gap",
      "!Building: gap",
    ]);
    expect(tap(/^Air defence/).textContent).toBe("Air defence: Musketeer");
    expect(tap(/^Building/).textContent).toBe("Building: none of your cards");
  });

  it("says when an item can't be checked, and which card isn't on the list", async () => {
    const { chips } = ladderBody().deck;
    await open({
      chips: chips.map((c) => (c.chip === "building" ? { ...c, status: "unknown" as const } : c)),
      unclassified: [{ id: 9, name: "New Card" }],
    });
    expect(tap(/^Building: can't check/).textContent).toBe(
      "Building: none of your cards. Not on the card list yet: New Card",
    );
  });
});

it("says it can't load when the answer isn't the Ladder tab's", async () => {
  await openApp("/deck-doctor", { decks: [] });
  expect(screen.getByRole("alert")).toBeTruthy();
});
