// The owner's win rate against each archetype: the win-condition cards in the opponent's deck
// (specs/004-deck-doctor FR-009). Pure.
import { WIN_CONDITIONS } from "./card-roles";
import type { WinRate } from "./decks";
import type { CountedBattle } from "./records";
import { MIN_ARCHETYPE_BATTLES } from "./samples";

const WINS: ReadonlySet<number> = new Set(WIN_CONDITIONS);

/** A win condition's card ID, or null: no card of the deck is a listed win condition. */
export type Archetype = number | null;

/** Whether a battle was against an archetype. A deck with two win conditions is both (US2 AS5). */
export const isAgainst = (
  { opponentCards }: Pick<CountedBattle, "opponentCards">,
  archetype: Archetype,
): boolean =>
  archetype === null
    ? !opponentCards.some((id) => WINS.has(id))
    : opponentCards.includes(archetype);

export interface ArchetypeRate {
  archetype: Archetype;
  rate: WinRate;
}

export interface ArchetypeRates {
  /** In enough battles: the lowest win rate first, then more battles, then the lower card ID. */
  judged: ArchetypeRate[];
  /** In too few: the most battles first. */
  unjudged: { archetype: Archetype; battles: number }[];
}

const order = (archetype: Archetype) => archetype ?? Infinity;

/** One pass, as this runs on every request over every battle. */
function countArchetypes(battles: readonly CountedBattle[]): Map<Archetype, WinRate> {
  const rates = new Map<Archetype, WinRate>();
  for (const { opponentCards, result } of battles) {
    const listed = opponentCards.filter((id) => WINS.has(id));
    for (const archetype of listed.length > 0 ? new Set(listed) : [null]) {
      const rate = rates.get(archetype) ?? { battles: 0, wins: 0 };
      rates.set(archetype, rate);
      rate.battles += 1;
      if (result === "win") rate.wins += 1;
    }
  }
  return rates;
}

export function rateArchetypes(battles: readonly CountedBattle[]): ArchetypeRates {
  const met = [...countArchetypes(battles)]
    .map(([archetype, rate]) => ({ archetype, rate }))
    .sort(
      (a, b) =>
        b.rate.battles - a.rate.battles || (order(a.archetype) < order(b.archetype) ? -1 : 1),
    );
  return {
    // Whole numbers, so the order is decided before rounding.
    judged: met
      .filter(({ rate }) => rate.battles >= MIN_ARCHETYPE_BATTLES)
      .sort((a, b) => a.rate.wins * b.rate.battles - b.rate.wins * a.rate.battles),
    unjudged: met
      .filter(({ rate }) => rate.battles < MIN_ARCHETYPE_BATTLES)
      .map(({ archetype, rate }) => ({ archetype, battles: rate.battles })),
  };
}
