import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { DeckView, Evidence, Overview } from "../apps/api/src/deck-doctor/contract";
import { expect, test } from "./fixtures";

// The Deck doctor in every state (specs/004-deck-doctor SC-002, SC-005, FR-028). Responses are
// mocked, so the figures don't depend on what is stored; the last tests use the real ones.
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NOTICE = /not affiliated with, endorsed, sponsored, or specifically approved by Supercell/;

const DECK = "26000001-26000002-26000003-26000004-26000005-26000006-26000007-26000008";
// The longest names in the game, and one that isn't stored.
const NAMES = ["Goblin Demolisher", "Elite Barbarians", "Skeleton Barrel", "Three Musketeers"];
const card = (i: number) => ({ id: 26000001 + i, name: NAMES[i % 5] ?? null });
const deck = Array.from({ length: 8 }, (_, i) => ({
  ...card(i),
  slot: ([null, "evolution", "hero"] as const)[i % 3] ?? null,
}));
const range = {
  battles: 1234,
  from: "2026-06-01T12:00:00.000Z",
  to: "2026-12-09T12:00:00.000Z",
};
const overall = { lossPercent: 48, battles: 1234, claim: "battles" };
const few = (needed: number) => ({ status: "too_few" as const, battles: needed - 1, needed });

const both = {
  cardsYouLoseTo: {
    status: "ok",
    overall,
    cards: Array.from({ length: 5 }, (_, i) => ({
      card: card(i),
      lossPercent: 71,
      battles: 14,
      claim: `card:${String(card(i).id)}`,
    })),
    unjudged: { cards: 12, mostBattles: 5, needed: 6 },
  },
  archetypes: [
    { status: "ok", archetype: card(2), winPercent: 25, battles: 14, claim: "archetype:26000003" },
    { status: "ok", archetype: null, winPercent: 50, battles: 8, claim: "archetype:none" },
    { archetype: card(3), ...few(4) },
  ],
  levels: {
    status: "ok",
    battles: 1234,
    claim: "battles",
    averageGap: -0.7,
    groups: (["under", "even", "over"] as const).map((group) => ({
      group,
      wins: 200,
      losses: 201,
      draws: 10,
      battles: 411,
      claim: `level:${group}`,
    })),
  },
} satisfies Partial<Overview>;

const filledOverview: Overview = {
  range,
  decks: [
    {
      deck: DECK,
      cards: deck,
      battles: 1234,
      lastPlayed: range.to,
      elixir: { average: 3.1, leftOut: [{ id: 28000006, name: "Mirror" }] },
    },
  ],
  ...both,
  time: {
    status: "ok",
    battles: 1300,
    claim: "time",
    hours: Array.from({ length: 24 }, (_, hour) =>
      hour % 2
        ? { hour, ...few(5) }
        : { hour, status: "ok", winPercent: 52, battles: 60, claim: `hour:${String(hour)}` },
    ),
    sessions: [
      { session: "short", status: "ok", winPercent: 52, battles: 600, claim: "session:short" },
      { session: "medium", status: "ok", winPercent: 50, battles: 600, claim: "session:medium" },
      { session: "long", ...few(5) },
    ],
    overall: { ...overall, claim: "time" },
    tilt: { status: "ok", lossPercent: 60, battles: 50, claim: "tilt" },
  },
  unclassified: [card(0), card(3)],
};
const emptyOverview: Overview = {
  range: null,
  decks: [],
  cardsYouLoseTo: few(6),
  archetypes: [],
  levels: few(10),
  time: few(20),
  unclassified: [],
};
const items = ["hitsAir", "smallSpell", "secondSpell", "winCondition", "tankKiller", "building"];
const filledDeck: DeckView = {
  deck: DECK,
  cards: deck,
  range,
  suggestions: {
    battles: 1234,
    claim: "battles",
    items: [
      {
        text: "Your deck has 1 card that hits air, and you lose 70% to Skeleton Barrel (n=10) vs 48% overall (n=1234). Consider swapping Elite Barbarians for Three Musketeers.",
        evidence: [
          {
            label: "Battles against Skeleton Barrel",
            claim: "card:26000003",
            scope: "deck",
            battles: 10,
          },
          { label: "Battles with this deck", claim: "battles", scope: "deck", battles: 1234 },
        ],
      },
    ],
  },
  modes: [
    { mode: "ladder_pol", status: "ok", winPercent: 52, battles: 900, claim: "mode:ladder_pol" },
    { mode: "war", status: "ok", winPercent: 50, battles: 330, claim: "mode:war" },
    { mode: "other", ...few(5) },
  ],
  coverage: {
    battles: 1234,
    claim: "battles",
    unclassified: [card(0), card(4)],
    items: items.map((item, i) => ({
      item: item as DeckView["coverage"]["items"][number]["item"],
      status: (["gap", "met", "unknown", "met", "gap", "optional"] as const)[i] ?? "met",
      have: i % 2,
      need: 1,
      cards: i % 2 ? [card(i), card(i + 1)] : [],
    })),
  },
  elixir: {
    average: 3.1,
    leftOut: [],
    battles: 1234,
    claim: "battles",
    sample: { sampledAt: "2026-12-01T07:15:00.000Z", outOfDate: true },
    topPlayers: [
      { card: card(2), decks: 12, average: 3.6 },
      { card: card(3), decks: 0 },
    ],
  },
  ...both,
};
const played = deck.map((c) => ({ ...c, level: 14, maxLevel: 16 }));
const evidence: Evidence = {
  claim: "card:26000003",
  card: card(2),
  deck,
  total: 60,
  page: 2,
  pages: 3,
  battles: Array.from({ length: 25 }, () => ({
    time: "2026-12-09T12:00:00.000Z",
    mode: "ladder_pol" as const,
    result: "loss" as const,
    ownCrowns: 0,
    opponentCrowns: 3,
    own: played,
    opponents: [played, played],
  })),
};

const STATES = [
  { name: "all decks, filled", path: "", body: filledOverview, shows: "vs 48% overall" },
  { name: "all decks, no battles yet", path: "", body: emptyOverview, shows: "No battles" },
  { name: "one deck, filled", path: `?deck=${DECK}`, body: filledDeck, shows: "Out of date." },
  {
    name: "the battles behind a claim",
    path: `/battles?claim=card:26000003&deck=${DECK}&page=2`,
    body: evidence,
    shows: "Page 2 of 3",
  },
  { name: "the request failed", path: "", body: null, shows: "Can't load your figures" },
];

const mock = (page: Page, body: object | null) =>
  page.route(/\/api\/deck-doctor/, (route) =>
    route.fulfill({ status: body ? 200 : 500, json: body ?? {} }),
  );

for (const { name, path, body, shows } of STATES) {
  test(`${name}: accessible, and no sideways scroll at 360 px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await mock(page, body);
    await page.goto(`/deck-doctor${path}`);
    await expect(page.getByText(shows).first()).toBeVisible();
    await expect(page.getByTestId("fan-content-notice")).toHaveText(NOTICE);
    await expect(page).toHaveTitle(/^(?!.*(clash|royale|supercell)).*Elixir Edge$/i);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    expect(results.violations.map((v) => `${v.id} (${v.impact ?? "?"}): ${v.help}`)).toEqual([]);
  });
}

test("opens from the Today screen, and a figure's n opens its battles", async ({ page }) => {
  await page.route("**/api/deck-doctor", (route) => route.fulfill({ json: filledOverview }));
  await page.route("**/api/deck-doctor/battles?**", (route) => route.fulfill({ json: evidence }));
  await page.goto("/");
  await page.getByRole("link", { name: "Deck doctor" }).click();
  await expect(page.getByRole("heading", { name: "All decks" })).toBeVisible();
  const request = page.waitForRequest("**/api/deck-doctor/battles?**");
  await page.getByRole("region", { name: "Cards you lose to" }).getByRole("link").first().click();
  expect(new URL((await request).url()).searchParams.get("claim")).toBe("card:26000001");
  await expect(page.getByText("60 battles, newest first")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "All decks" })).toBeVisible();
});

// SC-005's 2 seconds, with the processor slowed 4 times to stand in for a mid-range phone.
test("the real screen shows its figures in under 2 seconds", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  // Warm-up: a first start of the Worker or the browser isn't what is measured.
  await page.goto("/deck-doctor");
  await expect(page.getByRole("region", { name: "Your decks" })).toBeVisible();
  const started = Date.now();
  await page.goto("/deck-doctor");
  await expect(page.getByRole("region", { name: "Your decks" })).toBeVisible();
  expect(Date.now() - started).toBeLessThan(2000);
});

test("the real API refuses an unknown deck and claim", async ({ request }) => {
  expect((await request.get("/api/deck-doctor")).status()).toBe(200);
  expect((await request.get("/api/deck-doctor/decks/x")).status()).toBe(404);
  expect((await request.get("/api/deck-doctor/battles?claim=x")).status()).toBe(400);
});
