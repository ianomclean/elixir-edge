// The deck doctor's data and wording (specs/004-deck-doctor). Types only from the API: the Worker
// validates each response against its contract before sending it.
import type {
  Card,
  DeckCard,
  DeckView,
  Elixir,
  Evidence,
  Mode,
  Overview,
} from "../../../api/src/deck-doctor/contract";
import { plural } from "./format";
import { hasFields } from "./use-api";

export type * from "../../../api/src/deck-doctor/contract";

export const DECK_DOCTOR_PATH = "/deck-doctor";
export const BATTLES_PATH = `${DECK_DOCTOR_PATH}/battles`;
export const OVERVIEW_URL = "/api/deck-doctor";

export const deckHref = (deck: string) => `${DECK_DOCTOR_PATH}?deck=${encodeURIComponent(deck)}`;

/** The query naming a claim's battles, for the page and the API alike. */
function battlesQuery(claim: string, deck: string | null, page: number): string {
  const query = new URLSearchParams({ claim });
  if (deck !== null) query.set("deck", deck);
  if (page > 1) query.set("page", String(page));
  return query.toString();
}

export const battlesHref = (claim: string, deck: string | null, page = 1) =>
  `${BATTLES_PATH}?${battlesQuery(claim, deck, page)}`;
export const battlesUrl = (claim: string, deck: string | null, page: number) =>
  `${OVERVIEW_URL}/battles?${battlesQuery(claim, deck, page)}`;

/** In both views. */
const BOTH = ["cardsYouLoseTo", "archetypes"];

export const isOverview = (body: unknown): body is Overview =>
  hasFields(body, ["range", "decks", ...BOTH]);

export const deckUrl = (deck: string) => `${OVERVIEW_URL}/decks/${encodeURIComponent(deck)}`;

export const isDeckView = (body: unknown): body is DeckView =>
  hasFields(body, ["cards", "range", "modes", "coverage", "elixir", ...BOTH]);

export const MODES: Record<Mode["mode"], string> = {
  ladder_pol: "Ladder or Path of Legends",
  war: "War",
  other: "Other modes",
};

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

export const isEvidence = (body: unknown): body is Evidence =>
  hasFields(body, ["claim", "total", "battles"]);

const CLAIMS: Record<string, string> = {
  battles: "Every battle counted",
  "archetype:none": "Against decks with no listed win condition",
};

/** What a claim's battles have in common. */
export function claimTitle({ claim, card }: Pick<Evidence, "claim" | "card">): string {
  const [kind, value = ""] = claim.split(":");
  if (card) return `Against ${cardName(card)}`;
  if (kind === "mode") return MODES[value as Mode["mode"]];
  return CLAIMS[claim] ?? "Battles";
}
