// Loss rates by opposing card (specs/003-today-screen FR-010, research.md R6), the deck doctor's
// calculation: how often the owner loses when a card is in the opponent's deck, compared with how
// often they lose overall. Fixed rules over stored battles, with the number of battles behind each
// rate (constitution VI and VII). Only cards and results go in, so no player's tag is needed.

/** A card in fewer battles than this is never judged. */
export const MIN_CARD_BATTLES = 6;
const DECK_SIZE = 8;

/** A battle as stored: every deck on each side, as card IDs. */
export interface RecordedBattle {
  type: string;
  ownerDecks: readonly (readonly number[])[];
  opponentDecks: readonly (readonly number[])[];
}

/**
 * Whether each side had one player with one deck. In 2v2, duels and boat battles one card can't be
 * tied to one result. Deck size catches a duel (24 cards) or boat (12) under a new type name.
 */
export function isOneDeckBattle(battle: RecordedBattle): boolean {
  if (/duel|boat/i.test(battle.type)) return false;
  return [battle.ownerDecks, battle.opponentDecks].every(
    (decks) => decks.length === 1 && decks[0]?.length === DECK_SIZE,
  );
}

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
const compareRates = (a: LossRate, b: LossRate) => a.losses * b.battles - b.losses * a.battles;

export type Nemesis =
  | { cardId: number; card: LossRate; overall: LossRate }
  /** No card is in enough battles, or none has a loss rate above the overall one. */
  | { reason: "too_few_battles" | "none_above_overall" };

/**
 * The card whose loss rate is furthest above the overall rate. Ties go to the card in more battles,
 * then the lower card ID.
 */
export function findNemesis(battles: readonly OneDeckBattle[]): Nemesis {
  const overall: LossRate = { battles: 0, losses: 0 };
  const cards = new Map<number, LossRate>();
  const count = (rate: LossRate, lost: boolean) => {
    rate.battles += 1;
    if (lost) rate.losses += 1;
  };
  for (const { result, opponentCards } of battles) {
    const lost = result === "loss";
    count(overall, lost);
    for (const id of new Set(opponentCards)) {
      const rate = cards.get(id) ?? { battles: 0, losses: 0 };
      cards.set(id, rate);
      count(rate, lost);
    }
  }

  const [worst] = [...cards]
    .filter(([, rate]) => rate.battles >= MIN_CARD_BATTLES)
    .sort(([idA, a], [idB, b]) => compareRates(b, a) || b.battles - a.battles || idA - idB);
  if (!worst) return { reason: "too_few_battles" };
  const [cardId, card] = worst;
  return compareRates(card, overall) > 0
    ? { cardId, card, overall }
    : { reason: "none_above_overall" };
}
