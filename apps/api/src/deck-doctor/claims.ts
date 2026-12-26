// The battles behind each claim (specs/004-deck-doctor FR-023, contracts/deck-doctor-api.md). A claim
// is a name, such as `card:26000055`, for one filter over the owner's battles. Pure.
import { isAgainst } from "./archetypes";
import { levelGroup } from "./levels";
import { deckCards, type Battles, type CountedBattle, type PlayedBattle } from "./records";

/** The battles a claim counts, newest first. */
type Select = (battles: Battles) => readonly PlayedBattle[];

export interface Claim {
  /** The card the claim is about, if any. */
  cardId: number | null;
  select: Select;
}

const cardId = (value: string): number | null => (/^\d{1,9}$/.test(value) ? Number(value) : null);

/** The filter of a claim about counted battles, and the card it is about. */
function countedFilter(
  kind: string,
  value: string | undefined,
): { cardId?: number; keep: (battle: CountedBattle) => boolean } | null {
  if (kind === "battles") return value === undefined ? { keep: () => true } : null;
  if (value === undefined) return null;
  const id = cardId(value);
  switch (kind) {
    case "mode":
      return ["ladder_pol", "war", "other"].includes(value)
        ? { keep: (b) => b.mode === value }
        : null;
    case "card":
      return id === null ? null : { cardId: id, keep: (b) => b.opponentCards.includes(id) };
    case "archetype":
      if (value === "none") return { keep: (b) => isAgainst(b, null) };
      return id === null ? null : { cardId: id, keep: (b) => isAgainst(b, id) };
    case "level":
      return ["under", "even", "over"].includes(value)
        ? { keep: (b) => levelGroup(b) === value }
        : null;
    default:
      return null;
  }
}

/** A claim by name, for one deck or, with `deck` null, for all. Null when there is no such claim. */
export function parseClaim(name: string, deck: string | null): Claim | null {
  if (deck !== null && deckCards(deck) === null) return null;
  const [kind = "", value, ...rest] = name.split(":");
  if (rest.length > 0) return null;
  const filter = countedFilter(kind, value);
  if (!filter) return null;
  return {
    cardId: filter.cardId ?? null,
    select: ({ counted }) =>
      counted.filter((b) => (deck === null || b.deck === deck) && filter.keep(b)),
  };
}
