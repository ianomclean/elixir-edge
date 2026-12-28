import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Evidence, LevelledCard } from "@/lib/deck-doctor";
import {
  DECK,
  DECK_PATH,
  deckOf,
  deckViewBody,
  openApp,
  overviewBody,
  panel,
} from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const NOTHING_MORE = { elixirCost: null, picture: null };
const played = (...first: LevelledCard[]) =>
  deckOf()
    .map((c): LevelledCard => ({ ...c, ...NOTHING_MORE, level: 11 }))
    .toSpliced(0, first.length, ...first);
const HOG: LevelledCard = {
  id: 26000021,
  name: "Hog Rider",
  ...NOTHING_MORE,
  slot: "hero",
  level: 12,
};

const evidence = (changes: Partial<Evidence> = {}): Evidence => ({
  claim: "card:26000021",
  card: { id: 26000021, name: "Hog Rider", ...NOTHING_MORE },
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
      own: played(),
      opponents: [played(HOG)],
    },
  ],
  ...changes,
});

describe("the battles behind a claim (FR-023)", () => {
  it("US3 AS2: shows UK time, mode, result, crowns and both decks with levels", async () => {
    const fetched = await openApp("/deck-doctor/battles?claim=card:26000021", evidence());
    expect(fetched.mock.calls[0]?.[0]).toBe("/api/deck-doctor/battles?claim=card%3A26000021");
    const battle = panel("Against Hog Rider").getByRole("listitem").textContent;
    // 23:30 UTC in July is 00:30 the next day in the UK.
    expect(battle).toMatch(/^Lost 0–2, 2 July 2026, 00:30, War/);
    expect(battle).toContain("You: Card 1 level 11, ");
    expect(battle).toContain("Opponent: Hog Rider (Hero) level 12, ");
    expect(panel("Against Hog Rider").text()).toContain("1 battle, newest first.");
  });

  it("US3 AS1: says how many there are and pages through them all", async () => {
    await openApp(
      `/deck-doctor/battles?claim=battles&deck=${DECK}&page=2`,
      evidence({ claim: "battles", card: null, deck: played(), total: 60, page: 2, pages: 3 }),
    );
    expect(panel("Every battle counted").text()).toContain(
      "60 battles, newest first. Page 2 of 3.",
    );
    expect(panel("Every battle counted").text()).toContain("With one deck: Card 1, ");
    const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
    expect(href("Newer battles")).toBe(`/deck-doctor/battles?claim=battles&deck=${DECK}`);
    expect(href("Older battles")).toBe(`/deck-doctor/battles?claim=battles&deck=${DECK}&page=3`);
    expect(href("Back to the deck doctor")).toBe(DECK_PATH);
  });

  it("offers no other page when there is one", async () => {
    await openApp("/deck-doctor/battles?claim=card:26000021", evidence());
    expect(screen.queryByRole("link", { name: /Newer|Older/ })).toBeNull();
  });

  it.each([
    ["mode:war", "War"],
    ["level:under", "Your cards lower"],
    ["hour:23", "Played 23:00 to 00:00, UK time"],
    ["session:long", "In a sitting of 7 or more battles"],
    ["tilt", "Straight after 3 or more losses in a row"],
    ["archetype:none", "Against decks with no listed win condition"],
  ])("titles %s", async (claim, title) => {
    await openApp(`/deck-doctor/battles?claim=${claim}`, evidence({ claim, card: null }));
    expect(panel(title)).toBeTruthy();
  });

  it("says it can't load an unknown claim", async () => {
    await openApp("/deck-doctor/battles?claim=x", { error: "bad_request" }, 400);
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});

describe("every figure's n (FR-006, FR-023)", () => {
  const figures = {
    cardsYouLoseTo: {
      status: "ok",
      overall: { lossPercent: 48, battles: 50, claim: "battles" },
      cards: [{ card: { id: 5, name: "X" }, lossPercent: 71, battles: 14, claim: "card:5" }],
      unjudged: { cards: 0, mostBattles: 0, needed: 6 },
    },
    archetypes: [
      { status: "ok", archetype: null, winPercent: 60, battles: 9, claim: "archetype:none" },
    ],
  } satisfies Partial<Parameters<typeof overviewBody>[0]>;
  const links = () =>
    screen
      .getAllByRole("link", { name: /^n=\d+: see these battles$/ })
      .map((a) => a.getAttribute("href"));

  it("opens its battles from the all-decks view", async () => {
    await openApp("/deck-doctor", overviewBody({ ...figures, decks: [] }));
    expect(links()).toEqual([
      "/deck-doctor/battles?claim=card%3A5",
      "/deck-doctor/battles?claim=battles",
      "/deck-doctor/battles?claim=archetype%3Anone",
    ]);
  });

  it("opens only the deck's battles from its own view", async () => {
    await openApp(DECK_PATH, deckViewBody(figures));
    // With the suggestions, coverage and elixir panels' n.
    expect(links()).toHaveLength(6);
    for (const href of links()) expect(href).toContain(`&deck=${DECK}`);
  });
});
