// The owner's battles as the deck doctor counts them (specs/004-deck-doctor research.md R1, R3).
// load.ts asks D1 for one short JSON record per battle; this reads them. Pure.
import { hasOneDeckASide, type OneDeckBattle } from "./loss-rates";

export type Mode = "ladder_pol" | "war" | "other";
export type Slot = "evolution" | "hero" | null;

export interface DeckCard {
  id: number;
  slot: Slot;
}

/** Any battle the owner played, for the time pattern (FR-004). */
export interface PlayedBattle {
  /** battle_player's row number for the owner's side, unique to the battle. */
  row: number;
  /** UTC ISO-8601. */
  time: string;
  result: OneDeckBattle["result"];
}

/** A battle with one player and one 8-card deck on each side: the only ones counted (FR-004). */
export interface CountedBattle extends PlayedBattle, OneDeckBattle {
  mode: Mode;
  /** The owner's deck: see `deckKey`. */
  deck: string;
  /**
   * The owner's card levels minus the opponent's, added up over the 8 cards: eighths of an average
   * level (FR-011). Each level is measured from its card's own maximum (research.md R4).
   */
  levelGap: number;
}

export interface Battles {
  /** Newest first. */
  played: PlayedBattle[];
  /** Newest first. */
  counted: CountedBattle[];
}

const SLOT_MARK = { evolution: "e", hero: "h" } as const;

/**
 * A deck's identity (playbook): its cards by ID, each marked `e` or `h` in an Evolution or Hero
 * slot. Order and levels make no difference.
 */
export const deckKey = (cards: readonly DeckCard[]): string =>
  cards
    .toSorted((a, b) => a.id - b.id)
    .map(({ id, slot }) => `${String(id)}${slot ? SLOT_MARK[slot] : ""}`)
    .join("-");

/** The cards of a deck key, or null if it isn't one. */
export function deckCards(key: string): DeckCard[] | null {
  if (!/^\d{1,9}[eh]?(?:-\d{1,9}[eh]?){7}$/.test(key)) return null;
  return key.split("-").map((card) => ({
    id: Number.parseInt(card, 10),
    slot: card.endsWith("e") ? "evolution" : card.endsWith("h") ? "hero" : null,
  }));
}

const SLOTS: Record<string, Slot> = { e: "evolution", h: "hero" };

/** One battle as load.ts selects it. The parts of a side that is too short are null. */
export type BattleRecord = [
  row: number,
  time: string,
  mode: Mode,
  result: PlayedBattle["result"],
  type: string,
  /** Comma-separated card IDs, a space, then e, h or - for each card. */
  ownDeck: string | null,
  ownSize: number,
  /** 1 when the owner had a teammate. */
  teammate: 0 | 1,
  opponentCards: number[],
  opponentSize: number,
  /** 1 when there was a second opponent. */
  secondOpponent: 0 | 1,
  levelGap: number | null,
];

function keyOf(ownDeck: string): string {
  const [ids = "", slots = ""] = ownDeck.split(" ");
  return deckKey(
    ids.split(",").map((id, i) => ({ id: Number(id), slot: SLOTS[slots.charAt(i)] ?? null })),
  );
}

/**
 * Reads the records, each chunk a JSON array of them. At 5,000 battles this must stay within a few
 * milliseconds of processor time (research.md R1), so the native JSON parser does most of it.
 */
export function parseBattles(chunks: readonly string[]): Battles {
  const records = chunks.flatMap((chunk) => JSON.parse(chunk) as BattleRecord[]);
  records.sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : b[0] - a[0]));

  const decks = new Map<string, string>();
  const played: PlayedBattle[] = [];
  const counted: CountedBattle[] = [];
  for (const record of records) {
    const [row, time, mode, result, type, ownDeck, ownSize, teammate] = record;
    const [, , , , , , , , opponentCards, opponentSize, secondOpponent, levelGap] = record;
    const ownSizes = teammate ? [ownSize, 0] : [ownSize];
    const opponentSizes = secondOpponent ? [opponentSize, 0] : [opponentSize];
    if (ownDeck === null || levelGap === null || !hasOneDeckASide(type, ownSizes, opponentSizes)) {
      played.push({ row, time, result });
      continue;
    }
    let deck = decks.get(ownDeck);
    if (deck === undefined) {
      deck = keyOf(ownDeck);
      decks.set(ownDeck, deck);
    }
    const battle: CountedBattle = { row, time, result, mode, deck, opponentCards, levelGap };
    played.push(battle);
    counted.push(battle);
  }
  return { played, counted };
}
