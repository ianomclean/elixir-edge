import { describe, expect, it } from "vitest";
import type { BattleCard } from "../../src/deck-doctor/deck-figures";
import {
  decksIn,
  findWarDecks,
  selectedDeck,
  sharedCards,
  type WarBattle,
} from "../../src/deck-doctor/war-decks";
import battlelog from "../fixtures/battlelog.json";

const card = (id: number, slot: BattleCard["slot"] = null): BattleCard => ({
  id,
  slot,
  level: 14,
  maxLevel: 16,
});
/** 8 cards from this ID on. */
const deck = (from: number) => Array.from({ length: 8 }, (_, i) => card(from + i));
let hour = 0;
const battle = (cards: BattleCard[], type = "riverRacePvP", time?: string): WarBattle => {
  hour += 1;
  return { type, cards, time: time ?? new Date(Date.UTC(2026, 11, 7, hour)).toISOString() };
};
const first = (decks: { cards: readonly BattleCard[] }[]) => decks.map((d) => d.cards[0]?.id);

describe("the decks in a war battle (FR-021)", () => {
  it("is one for a single battle, and for a boat battle with 8 cards", () => {
    expect(decksIn(battle(deck(1)))).toEqual([deck(1)]);
    expect(decksIn(battle(deck(1), "boatBattle"))).toEqual([deck(1)]);
  });

  it("is none for a boat battle with more, or cards that can't be told apart", () => {
    expect(decksIn(battle([...deck(1), ...deck(11).slice(4)], "boatBattle"))).toEqual([]);
    expect(decksIn(battle([...deck(1), ...deck(11)], "boatBattle"))).toEqual([]);
    expect(decksIn(battle(deck(1).slice(1), "riverRaceDuel"))).toEqual([]);
    expect(decksIn(battle([], "riverRaceDuel"))).toEqual([]);
  });

  it("is one for each round of a duel, cut where the recorded duels' rounds are", () => {
    const duels = battlelog.filter((b) => /duel/i.test(b.type));
    expect(duels.length).toBeGreaterThan(1);
    for (const { type, team } of duels) {
      const [owner] = team as { cards: { id: number }[]; rounds: { cards: { id: number }[] }[] }[];
      if (!owner) throw new Error("no owner");
      const cut = decksIn({ type, cards: owner.cards.map(({ id }) => card(id)) });
      expect(cut.map((d) => d.map((c) => c.id))).toEqual(
        owner.rounds.map((round) => round.cards.map((c) => c.id)),
      );
    }
  });
});

describe("the war decks (FR-020)", () => {
  it("US3 AS4: lists all 3 decks of a duel", () => {
    const duel = battle([...deck(1), ...deck(11), ...deck(21)], "riverRaceDuel");
    expect(first(findWarDecks([duel]))).toEqual([1, 11, 21]);
  });

  it("numbers decks by first use, so playing one again moves nothing", () => {
    const played = [battle(deck(1)), battle(deck(11)), battle(deck(21)), battle(deck(1))];
    const decks = findWarDecks(played.toReversed());
    expect(decks.map((d) => d.number)).toEqual([1, 2, 3]);
    expect(first(decks)).toEqual([1, 11, 21]);
    expect(decks[0]?.lastUsed).toBe(played[3]?.time);
  });

  it("US3 AS5: keeps only the latest version of an edited deck", () => {
    const edited = [...deck(1).slice(0, 7), card(99)];
    const decks = findWarDecks([battle(deck(1)), battle(deck(11)), battle(edited)]);
    expect(first(decks)).toEqual([11, 1]);
    expect(decks[1]?.cards).toEqual(edited);
  });

  it("takes two decks that share 4 cards, and not 5", () => {
    const sharing = (n: number) => [...deck(1).slice(0, n), ...deck(50).slice(n)];
    expect(findWarDecks([battle(deck(1)), battle(sharing(4))])).toHaveLength(2);
    expect(findWarDecks([battle(deck(1)), battle(sharing(5))])).toHaveLength(1);
  });

  it("takes the 4 used last", () => {
    const decks = [1, 11, 21, 31, 41].map((id) => battle(deck(id)));
    expect(first(findWarDecks(decks))).toEqual([11, 21, 31, 41]);
    expect(findWarDecks([])).toEqual([]);
  });

  it("shows a deck's cards in the order of its latest battle", () => {
    const [decks] = [findWarDecks([battle(deck(1)), battle(deck(1).toReversed())])];
    expect(first(decks)).toEqual([8]);
  });
});

describe("shared cards (FR-023)", () => {
  const numbered = (...cards: BattleCard[][]) => cards.map((c, i) => ({ number: i + 1, cards: c }));

  it("US3 AS1: finds none in 4 decks with 32 different cards", () => {
    const decks = numbered(deck(1), deck(11), deck(21), deck(31));
    expect(sharedCards(decks)).toEqual({ shared: [], different: 32 });
  });

  it("US3 AS2: names each shared card's decks, whatever its slot", () => {
    const third = [card(1, "evolution"), ...deck(21).slice(1)];
    expect(sharedCards(numbered(deck(1), deck(11), third, deck(31)))).toEqual({
      shared: [{ id: 1, decks: [1, 3] }],
      different: 31,
    });
  });
});

describe("the deck selected first (FR-024)", () => {
  const rates = (...of: [wins: number, battles: number, hasSwap?: boolean][]) =>
    selectedDeck(
      of.map(([wins, battles, hasSwap = false], i) => ({
        number: i + 1,
        rate: { wins, battles },
        hasSwap,
      })),
    );

  it("US3 AS10: is the lowest win rate from at least 5 battles", () => {
    expect(rates([9, 14], [7, 13], [4, 12], [0, 4])).toBe(3);
    expect(rates([9, 14], [7, 13], [4, 12], [0, 5])).toBe(4);
  });

  it("compares before rounding, and takes the lower number in a tie", () => {
    expect(rates([334, 1000], [333, 1000])).toBe(2);
    expect(rates([4, 8], [3, 6])).toBe(1);
  });

  it("US3 AS11: is the first with a swap when none has 5 battles, else deck 1", () => {
    expect(rates([1, 4], [1, 4, true], [0, 4, true])).toBe(2);
    expect(rates([1, 4], [1, 4])).toBe(1);
  });
});
