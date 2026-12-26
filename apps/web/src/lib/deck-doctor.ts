// The deck doctor's data and wording (specs/004-deck-doctor). Types only from the API: the Worker
// validates each response against its contract before sending it.
import type { Card, DeckCard, Elixir, Overview } from "../../../api/src/deck-doctor/contract";
import { plural } from "./format";
import { hasFields } from "./use-api";

export type { Card, DeckCard, Elixir, Overview } from "../../../api/src/deck-doctor/contract";

export const DECK_DOCTOR_PATH = "/deck-doctor";
export const OVERVIEW_URL = "/api/deck-doctor";

export const deckHref = (deck: string) => `${DECK_DOCTOR_PATH}?deck=${encodeURIComponent(deck)}`;

export const isOverview = (body: unknown): body is Overview => hasFields(body, ["range", "decks"]);

const SLOTS = { evolution: " (Evolution)", hero: " (Hero)" };

/** A card whose name isn't stored yet is never shown as another card. */
export const cardName = (card: Card | DeckCard): string =>
  `${card.name ?? "unknown card"}${"slot" in card && card.slot ? SLOTS[card.slot] : ""}`;

export const cardNames = (cards: readonly (Card | DeckCard)[]) => cards.map(cardName).join(", ");

/** "Average elixir 3.1", and which cards it leaves out. */
export function elixirText({ average, leftOut }: Elixir): string {
  if (average === null) return "Average elixir not known yet";
  const left = leftOut.length > 0 ? ` (without ${cardNames(leftOut)}: no elixir cost)` : "";
  return `Average elixir ${average.toFixed(1)}${left}`;
}

export const battlesText = (n: number) => plural(n, "battle", "battles");
