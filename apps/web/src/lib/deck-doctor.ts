// The deck doctor's data and wording (specs/006-deck-doctor-v2). Types only from the API: the Worker
// validates each response against its contract before sending it.
import type {
  Card,
  Evidence,
  Ladder,
  LadderView,
  ShownDeckCard,
  War,
} from "../../../api/src/deck-doctor/contract";
import { plural, ukDate } from "./format";
import { hasFields } from "./use-api";

export type * from "../../../api/src/deck-doctor/contract";

export type Mode = Evidence["battles"][number]["mode"];

export const DECK_DOCTOR_PATH = "/deck-doctor";
export const WAR_PATH = `${DECK_DOCTOR_PATH}?tab=war`;
export const BATTLES_PATH = `${DECK_DOCTOR_PATH}/battles`;
const API = "/api/deck-doctor";
export const LADDER_URL = `${API}/ladder`;
export const WAR_URL = `${API}/war`;

export const isLadder = (body: unknown): body is Ladder => hasFields(body, ["generatedAt", "deck"]);

export const isWar = (body: unknown): body is War =>
  hasFields(body, ["generatedAt", "decks", "shared", "selected"]);

/** Which battles a list shows: those a claim counts, of one deck and mode or, where null, of any. */
export interface Counted {
  claim: string;
  deck: string | null;
  mode: Mode | null;
  page?: number;
}

/** The query naming a claim's battles, for the page and the API alike. */
function battlesQuery({ claim, deck, mode, page = 1 }: Counted): string {
  const query = new URLSearchParams({ claim });
  if (deck !== null) query.set("deck", deck);
  if (mode !== null) query.set("mode", mode);
  if (page > 1) query.set("page", String(page));
  return query.toString();
}

export const battlesHref = (counted: Counted) => `${BATTLES_PATH}?${battlesQuery(counted)}`;
export const battlesUrl = (counted: Counted) => `${API}/battles?${battlesQuery(counted)}`;

export const MODES: Record<Mode, string> = {
  ladder_pol: "Ladder or Path of Legends",
  war: "War",
  other: "Other modes",
};

/** The mode an address names, or null: every mode. */
export const modeNamed = (name: string | null): Mode | null =>
  name !== null && Object.hasOwn(MODES, name) ? (name as Mode) : null;

const SLOTS = { evolution: " (Evolution)", hero: " (Hero)" };

/** A card whose name isn't stored yet is never shown as another card. */
export const cardName = (card: Card | ShownDeckCard): string =>
  `${card.name ?? "unknown card"}${"slot" in card && card.slot ? SLOTS[card.slot] : ""}`;

export const cardNames = (cards: readonly (Card | ShownDeckCard)[]) =>
  cards.map(cardName).join(", ");

/** What a deck is named after (FR-008). */
export const winConditionName = ({ winCondition }: Pick<LadderView, "winCondition">): string =>
  winCondition ? cardName(winCondition) : "No win condition";

/** An average elixir at one decimal, as the game shows it. */
export const elixirText = (average: number | null): string =>
  average === null ? "?" : average.toFixed(1);

export const battlesText = (n: number) => plural(n, "battle", "battles");

export const isEvidence = (body: unknown): body is Evidence =>
  hasFields(body, ["claim", "total", "battles"]);

/** What a claim's battles have in common. */
export function claimTitle({ claim, card }: Pick<Evidence, "claim" | "card">): string {
  const [kind, value = ""] = claim.split(":");
  if (card) return `Against ${cardName(card)}`;
  return kind === "days" ? `In the 10 days up to ${ukDate(value)}` : "Every battle counted";
}
