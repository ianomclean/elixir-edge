// Loss rates by opposing card, shared by the Today screen's nemesis card (specs/003-today-screen
// FR-010) and "cards you lose to" (specs/004-deck-doctor FR-008), so they can't
// disagree: how often the owner loses when a card is in the opponent's deck, compared with how often
// they lose overall. Fixed rules over stored battles, with the number of battles behind each
// rate (constitution VI and VII). Only cards and results go in, so no player's tag is needed.

import { MIN_CARD_BATTLES } from "./samples";

const DECK_SIZE = 8;

/** A battle as stored: every deck on each side, as card IDs. */
export interface RecordedBattle {
  type: string;
  ownerDecks: readonly (readonly number[])[];
  opponentDecks: readonly (readonly number[])[];
}

/**
 * Whether each side had one player with one deck, given the cards in every deck on each side. In
 * 2v2, duels and boat battles one card can't be tied to one result. Deck size catches a duel (24
 * cards) or boat (12) under a new type name.
 */
export const hasOneDeckASide = (
  type: string,
  ownerDeckSizes: readonly number[],
  opponentDeckSizes: readonly number[],
): boolean =>
  !/duel|boat/i.test(type) &&
  [ownerDeckSizes, opponentDeckSizes].every((s) => s.length === 1 && s[0] === DECK_SIZE);

export const isOneDeckBattle = (battle: RecordedBattle): boolean =>
  hasOneDeckASide(
    battle.type,
    battle.ownerDecks.map((d) => d.length),
    battle.opponentDecks.map((d) => d.length),
  );

export interface OneDeckBattle {
  result: "win" | "loss" | "draw";
  /** Card IDs: a card is the same whatever its level or its Evolution or Hero slot. */
  opponentCards: readonly number[];
}

/** A loss rate and the battles behind it. A draw is a battle but not a loss. */
export interface LossRate {
  battles: number;
  losses: number;
}

export const lossPercent = (rate: LossRate) => Math.round((100 * rate.losses) / rate.battles);

/** Above 0 when `a` is the higher rate. Whole numbers, so equal rates compare as equal. */
export const compareRates = (a: LossRate, b: LossRate) =>
  a.losses * b.battles - b.losses * a.battles;

/** 10 or more percentage points above, in whole numbers: decided before rounding. */
export const isWellAbove = (rate: LossRate, overall: LossRate): boolean =>
  10 * (rate.losses * overall.battles - overall.losses * rate.battles) >=
  rate.battles * overall.battles;

/** One opposing card, and the battles it was in. */
export interface CardRate {
  cardId: number;
  card: LossRate;
}

export interface CardRates {
  overall: LossRate;
  /** Cards in enough battles, the highest loss rate first. Ties: more battles, then lower ID. */
  judged: CardRate[];
  /** Cards in too few battles: how many there are, and the most battles any of them is in. */
  unjudged: { cards: number; mostBattles: number };
}

/** The loss rate with each opposing card. A card twice in a deck counts once. */
export function rateCards(battles: readonly OneDeckBattle[]): CardRates {
  const overall: LossRate = { battles: 0, losses: 0 };
  const cards = new Map<number, LossRate>();
  const count = (rate: LossRate, lost: boolean) => {
    rate.battles += 1;
    if (lost) rate.losses += 1;
  };
  for (const { result, opponentCards } of battles) {
    const lost = result === "loss";
    count(overall, lost);
    for (const [i, id] of opponentCards.entries()) {
      if (opponentCards.indexOf(id) !== i) continue;
      let rate = cards.get(id);
      if (!rate) cards.set(id, (rate = { battles: 0, losses: 0 }));
      count(rate, lost);
    }
  }
  const all = [...cards].map(([cardId, card]) => ({ cardId, card }));
  const few = all.filter(({ card }) => card.battles < MIN_CARD_BATTLES);
  return {
    overall,
    judged: all
      .filter(({ card }) => card.battles >= MIN_CARD_BATTLES)
      .sort(
        (a, b) =>
          compareRates(b.card, a.card) || b.card.battles - a.card.battles || a.cardId - b.cardId,
      ),
    unjudged: { cards: few.length, mostBattles: Math.max(0, ...few.map((c) => c.card.battles)) },
  };
}

/** The judged cards with a loss rate above the overall one, furthest above first. */
export const cardsAboveOverall = ({ judged, overall }: CardRates): CardRate[] =>
  judged.filter(({ card }) => compareRates(card, overall) > 0);

export type Nemesis =
  | { cardId: number; card: LossRate; overall: LossRate }
  /** No card is in enough battles, or none has a loss rate above the overall one. */
  | { reason: "too_few_battles" | "none_above_overall" };

/** The card whose loss rate is furthest above the overall rate. */
export function findNemesis(battles: readonly OneDeckBattle[]): Nemesis {
  const rates = rateCards(battles);
  if (rates.judged.length === 0) return { reason: "too_few_battles" };
  const [worst] = cardsAboveOverall(rates);
  return worst ? { ...worst, overall: rates.overall } : { reason: "none_above_overall" };
}
