// Deck doctor responses for tests, and the app opened at one of its paths.
import { act, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { vi } from "vitest";
import { App } from "@/App";
import type { Ideas, Ladder, LadderView, LevelledCard, ShownCard } from "@/lib/deck-doctor";

export const DECK = "1-2-3-4-5-6-7-8";

/** A card with its picture. */
export const shown = (
  id: number,
  name: string | null,
  elixirCost: number | null = 3,
): ShownCard => ({
  id,
  name,
  elixirCost,
  picture: `https://api-assets.clashroyale.com/cards/300/${String(id)}.png`,
});

/** 8 cards at level 14: these, then made-up ones. */
export const cardsOf = (...first: LevelledCard[]): LevelledCard[] => [
  ...first,
  ...Array.from({ length: 8 - first.length }, (_, i) => ({
    ...shown(90 + i, `Card ${String(i + 1)}`),
    slot: null,
    level: 14,
  })),
];

const chip = (
  name: LadderView["chips"][number]["chip"],
  have: number,
  need: number,
  ...cards: ShownCard[]
): LadderView["chips"][number] => ({
  chip: name,
  status: have >= need ? "met" : "gap",
  have,
  need,
  cards,
  metBy: name === "bigSpell" ? "secondSmallSpell" : null,
});

type Idea = Ideas["items"][number];

/** A swap of the deck's first card, or `out`, for a card named `into`. */
export const idea = (into: string, changes: Partial<Idea> = {}): Idea => ({
  out: { ...shown(90, "Card 1"), slot: null, level: 14 },
  in: { ...shown(26000001, into), slot: null, level: 13 },
  answers: [],
  reasons: [
    {
      kind: "gap",
      text: "Only 1 of your cards hits air",
      evidence: [{ label: "42 battles", claim: "battles", battles: 42 }],
      sample: null,
    },
  ],
  ...changes,
});

export const ideasOf = (...items: Idea[]): Ideas => ({ battles: 42, claim: "battles", items });

export function ladderBody(changes: Partial<LadderView> = {}): Ladder & { deck: LadderView } {
  return {
    generatedAt: "2026-12-10T12:00:00.000Z",
    deck: {
      deck: DECK,
      cards: cardsOf(),
      winCondition: shown(26000021, "Hog Rider", 4),
      elixir: { average: 3, leftOut: [] },
      range: { battles: 42, from: "2026-12-01T12:00:00.000Z", to: "2026-12-09T12:00:00.000Z" },
      winRate: { status: "ok", winPercent: 54, battles: 42, claim: "battles" },
      swaps: ideasOf(),
      used: 42,
      of: 50,
      elixirComparison: {
        average: 3,
        leftOut: [],
        battles: 42,
        claim: "battles",
        sample: null,
        topPlayers: [],
      },
      trend: Array.from({ length: 10 }, (_, i) => ({
        day: `2026-12-${String(i + 1).padStart(2, "0")}`,
        status: "too_few" as const,
        battles: 0,
        needed: 5,
      })),
      beats: { status: "too_few", battles: 0, needed: 6 },
      chips: [
        chip("winCondition", 1, 1, shown(26000021, "Hog Rider", 4)),
        chip("smallSpell", 2, 1, shown(28000011, "The Log", 2)),
        chip("bigSpell", 2, 1, shown(28000011, "The Log", 2)),
        chip("airDefence", 1, 2, shown(26000014, "Musketeer", 4)),
        chip("building", 0, 1),
      ],
      unclassified: [],
      ...changes,
    },
  };
}

/** Opens the app at `path` with the API answering `body`, and waits for it. */
export async function openApp(path: string, body: unknown, status = 200) {
  window.history.replaceState(null, "", path);
  const fetched = vi.fn<(url: string) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body, { status })),
  );
  vi.stubGlobal("fetch", fetched);
  render(createElement(App));
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  return fetched;
}

/** Queries within the panel with this title. */
export const region = (title: string) => within(screen.getByRole("region", { name: title }));
