// Deck doctor responses for tests, and the app opened at one of its paths.
import { act, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { vi } from "vitest";
import { App } from "@/App";
import type { DeckCard, DeckView, Overview } from "@/lib/deck-doctor";

export const DECK = "1-2-3-4-5-6-7-8";
export const deckOf = (...first: DeckCard[]): DeckCard[] => [
  ...first,
  ...Array.from({ length: 8 - first.length }, (_, i) => ({
    id: 90 + i,
    name: `Card ${String(i + 1)}`,
    slot: null,
  })),
];

/** The panels of both views, with nothing to show. */
const EMPTY = {
  cardsYouLoseTo: { status: "too_few", battles: 0, needed: 6 },
  archetypes: [],
  levels: { status: "too_few", battles: 0, needed: 10 },
} satisfies Partial<Overview & DeckView>;

export function overviewBody(changes: Partial<Overview> = {}): Overview {
  return {
    range: { battles: 12, from: "2026-06-30T23:30:00.000Z", to: "2026-12-09T12:00:00.000Z" },
    decks: [
      {
        deck: DECK,
        cards: deckOf(
          { id: 1, name: "Knight", slot: "evolution" },
          { id: 2, name: null, slot: null },
        ),
        battles: 12,
        lastPlayed: "2026-12-09T12:00:00.000Z",
        elixir: { average: 3.125, leftOut: [] },
      },
    ],
    ...EMPTY,
    time: { status: "too_few", battles: 0, needed: 20 },
    unclassified: [],
    ...changes,
  };
}

export function deckViewBody(changes: Partial<DeckView> = {}): DeckView {
  const needs = { status: "too_few", battles: 0, needed: 5 } as const;
  return {
    deck: DECK,
    cards: deckOf(),
    range: { battles: 9, from: "2026-12-01T12:00:00.000Z", to: "2026-12-09T12:00:00.000Z" },
    suggestions: { battles: 9, claim: "battles", items: [] },
    modes: [
      { mode: "ladder_pol", ...needs },
      { mode: "war", ...needs },
      { mode: "other", ...needs },
    ],
    coverage: {
      battles: 9,
      claim: "battles",
      unclassified: [],
      items: (
        ["hitsAir", "smallSpell", "secondSpell", "winCondition", "tankKiller", "building"] as const
      ).map((item) => ({ item, status: "met", have: 1, need: 1, cards: [] })),
    },
    elixir: { average: 3, leftOut: [], battles: 9, claim: "battles", sample: null, topPlayers: [] },
    ...EMPTY,
    ...changes,
  };
}

export const DECK_PATH = `/deck-doctor?deck=${DECK}`;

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

/** What an element says, without the words only a screen reader gets. */
export const shownText = (element: Element): string =>
  element.textContent.replaceAll(": see these battles", "");

/** Queries within the panel with this title. */
export function panel(title: string) {
  const element = screen.getByRole("heading", { name: title }).closest("section");
  if (!element) throw new Error(`no ${title} panel`);
  return { ...within(element), text: () => shownText(element) };
}
