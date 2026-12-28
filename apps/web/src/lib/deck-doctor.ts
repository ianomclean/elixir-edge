// The deck doctor's data and wording (specs/004-deck-doctor). Types only from the API: the Worker
// validates each response against its contract before sending it.
import type { Card, DeckCard, Evidence, Ladder, Mode } from "../../../api/src/deck-doctor/contract";
import { plural } from "./format";
import { hasFields } from "./use-api";

export type * from "../../../api/src/deck-doctor/contract";

export const DECK_DOCTOR_PATH = "/deck-doctor";
export const BATTLES_PATH = `${DECK_DOCTOR_PATH}/battles`;
const API = "/api/deck-doctor";
export const LADDER_URL = `${API}/ladder`;

export const isLadder = (body: unknown): body is Ladder => hasFields(body, ["generatedAt", "deck"]);

/** Which battles a list shows: those a claim counts, of one deck and mode or, where null, of any. */
export interface Counted {
  claim: string;
  deck: string | null;
  mode: Mode["mode"] | null;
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

export const MODES: Record<Mode["mode"], string> = {
  ladder_pol: "Ladder or Path of Legends",
  war: "War",
  other: "Other modes",
};

/** The mode an address names, or null: every mode. */
export const modeNamed = (name: string | null): Mode["mode"] | null =>
  name !== null && Object.hasOwn(MODES, name) ? (name as Mode["mode"]) : null;

const SLOTS = { evolution: " (Evolution)", hero: " (Hero)" };

/** A card whose name isn't stored yet is never shown as another card. */
export const cardName = (card: Card | DeckCard): string =>
  `${card.name ?? "unknown card"}${"slot" in card && card.slot ? SLOTS[card.slot] : ""}`;

export const cardNames = (cards: readonly (Card | DeckCard)[]) => cards.map(cardName).join(", ");

/** An average elixir at one decimal, as the game shows it. */
export const elixirText = (average: number | null): string =>
  average === null ? "?" : average.toFixed(1);

export const battlesText = (n: number) => plural(n, "battle", "battles");

export const isEvidence = (body: unknown): body is Evidence =>
  hasFields(body, ["claim", "total", "battles"]);

/** "20:00 to 21:00". */
export const hourText = (hour: number): string =>
  [hour, hour + 1].map((h) => `${String(h % 24).padStart(2, "0")}:00`).join(" to ");

export const SESSIONS = {
  short: "1 to 3 battles",
  medium: "4 to 6 battles",
  long: "7 or more battles",
};

const CLAIMS: Record<string, string> = {
  battles: "Every battle counted",
  "level:under": "Your cards lower",
  "level:even": "Card levels about even",
  "level:over": "Your cards higher",
  time: "Every battle of any type",
  "session:short": `In a sitting of ${SESSIONS.short}`,
  "session:medium": `In a sitting of ${SESSIONS.medium}`,
  "session:long": `In a sitting of ${SESSIONS.long}`,
  tilt: "Straight after 3 or more losses in a row",
  "archetype:none": "Against decks with no listed win condition",
};

/** What a claim's battles have in common. */
export function claimTitle({ claim, card }: Pick<Evidence, "claim" | "card">): string {
  const [kind, value = ""] = claim.split(":");
  if (card) return `Against ${cardName(card)}`;
  if (kind === "hour") return `Played ${hourText(Number(value))}, UK time`;
  if (kind === "mode") return MODES[value as Mode["mode"]];
  return CLAIMS[claim] ?? "Battles";
}
