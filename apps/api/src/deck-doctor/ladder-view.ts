// The Ladder deck tab (specs/006-deck-doctor-v2 US1, contracts/deck-doctor-api.md). Pure.
import type { Beats, Chip, Ladder, TrendPoint } from "./contract";
import { deckChips, unclassified } from "./coverage";
import { deckFigures, ideasFor, topLevelFor, type BattleCard } from "./deck-figures";
import { winPercent } from "./decks";
import { chooseLadderDeck } from "./ladder";
import { cardsAboveOverall, lossPercent, rateCards } from "./loss-rates";
import type { CountedBattle } from "./records";
import { MIN_CARD_BATTLES, tooFew } from "./samples";
import { trendOf } from "./trend";
import {
  cardOf,
  elixirComparison,
  shownCard,
  type DoctorData,
  type StoredCards,
  type TopRates,
} from "./views";

const MAX_BEATS = 4;

/** Up to 4 cards the owner loses to more often than overall, furthest above first (FR-010). */
export function beatsOf(battles: readonly CountedBattle[], cards: StoredCards): Beats {
  const rates = rateCards(battles);
  if (rates.judged.length === 0) return tooFew(rates.unjudged.mostBattles, MIN_CARD_BATTLES);
  return {
    status: "ok",
    overall: {
      lossPercent: lossPercent(rates.overall),
      battles: rates.overall.battles,
      claim: "battles",
    },
    cards: cardsAboveOverall(rates)
      .slice(0, MAX_BEATS)
      .map(({ cardId, card }) => ({
        card: shownCard(cards, cardId),
        lossPercent: lossPercent(card),
        battles: card.battles,
        claim: `card:${String(cardId)}`,
      })),
  };
}

const trendPoints = (battles: readonly CountedBattle[], now: Date): TrendPoint[] =>
  trendOf(battles, now).map((point) => {
    if (point.status === "too_few") return point;
    const { day, status, rate } = point;
    const { battles: n } = rate;
    return { day, status, winPercent: winPercent(rate), battles: n, claim: `days:${day}` };
  });

const chipsOf = (deck: readonly number[], cards: StoredCards): Chip[] =>
  deckChips(deck).map((chip) => ({ ...chip, cards: chip.cards.map((id) => shownCard(cards, id)) }));

const ofDeck = (counted: readonly CountedBattle[], deck: string) =>
  counted.filter((b) => b.deck === deck && b.mode === "ladder_pol");

/** The Ladder deck's latest battle, whose cards and order the tab shows. */
export function latestLadderBattle(counted: readonly CountedBattle[]): CountedBattle | null {
  const chosen = chooseLadderDeck(counted);
  return (chosen && ofDeck(counted, chosen.deck)[0]) ?? null;
}

/** `played`: the owner's cards in `latestLadderBattle`. */
export function ladderView(
  data: DoctorData & { topRates: TopRates },
  played: readonly BattleCard[],
): Ladder {
  const { battles: all, cards, now } = data;
  const generatedAt = now.toISOString();
  const chosen = chooseLadderDeck(all.counted);
  if (!chosen) return { generatedAt, deck: null };
  const battles = ofDeck(all.counted, chosen.deck);
  const topLevel = topLevelFor(data, played);
  const figures = deckFigures(data, chosen.deck, battles, played, topLevel);
  const ids = played.map((c) => c.id);
  return {
    generatedAt,
    deck: {
      ...figures,
      swaps: ideasFor(data, figures, battles, topLevel),
      used: chosen.used,
      of: chosen.of,
      elixirComparison: elixirComparison(battles.length, data, figures.cards),
      trend: trendPoints(battles, now),
      beats: beatsOf(battles, cards),
      chips: chipsOf(ids, cards),
      unclassified: unclassified(ids).map((id) => cardOf(cards, id)),
    },
  };
}
