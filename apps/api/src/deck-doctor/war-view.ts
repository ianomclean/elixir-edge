// The War decks tab (specs/006-deck-doctor-v2 US3, contracts/deck-doctor-api.md). Pure.
import type { War } from "./contract";
import { deckFigures, ideasFor, topLevelFor } from "./deck-figures";
import { winRate } from "./decks";
import { shownCard, type DoctorData, type TopRates } from "./views";
import { findWarDecks, selectedDeck, sharedCards, type WarBattle, type WarDeck } from "./war-decks";
import type { WarWeek } from "./war-week";

export interface WeekDecks {
  week: "this" | "last";
  decks: WarDeck[];
}

/** This week's decks, or last week's until this one has a deck (FR-020). Battles of both, any order. */
export function weekDecks(battles: readonly WarBattle[], { start }: WarWeek): WeekDecks {
  const decks = findWarDecks(battles.filter((b) => b.time >= start));
  if (decks.length > 0) return { week: "this", decks };
  return { week: "last", decks: findWarDecks(battles.filter((b) => b.time < start)) };
}

export function warView(
  data: DoctorData & { topRates: TopRates },
  { week, decks }: WeekDecks,
  { warDayStart }: WarWeek,
): War {
  const { cards, battles: all, now } = data;
  const topLevel = topLevelFor(data, ...decks.map((d) => d.cards));
  const viewed = decks.map(({ number, deck, cards: played, lastUsed }) => {
    // Only single war battles have one result for one deck (FR-021).
    const battles = all.counted.filter((b) => b.deck === deck && b.mode === "war");
    const figures = deckFigures(data, deck, battles, played, topLevel);
    const taken = new Set(
      decks.filter((d) => d.number !== number).flatMap((d) => d.cards.map((c) => c.id)),
    );
    return {
      rate: winRate(battles),
      view: {
        number,
        ...figures,
        playedToday: warDayStart === null ? null : lastUsed >= warDayStart,
        swaps: ideasFor(data, figures, battles, topLevel, taken),
      },
    };
  });
  const { shared, different } = sharedCards(decks);
  return {
    generatedAt: now.toISOString(),
    week,
    decks: viewed.map((d) => d.view),
    shared: shared.map(({ id, decks: numbers }) => ({
      card: shownCard(cards, id),
      decks: numbers,
    })),
    differentCards: different,
    selected: selectedDeck(
      viewed.map(({ rate, view }) => ({
        number: view.number,
        rate,
        hasSwap: view.swaps.items.length > 0,
      })),
    ),
  };
}
