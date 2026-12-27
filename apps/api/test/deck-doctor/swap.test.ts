import { describe, expect, it } from "vitest";
import { findSwap, type Gap, type OwnedCard } from "../../src/deck-doctor/swap";
import {
  ARCHERS,
  ARROWS,
  BABY_DRAGON,
  CANNON,
  FIREBALL,
  GOBLINS,
  GOLEM,
  HOG,
  KNIGHT,
  LOG,
  MINI_PEKKA,
  MINIONS,
  MUSKETEER,
  ONE_AIR,
  owned,
  PRINCE,
  STORED,
  swapped,
  BARREL,
} from "../support/doctor-deck";

const costOf = (id: number) => STORED.get(id)?.elixirCost ?? null;
const swap = (gap: Gap, deck: number[], cards: OwnedCard[], cost = costOf) =>
  findSwap(gap, deck, cards, cost);

describe("the card to add (FR-016)", () => {
  it("is the one with the highest level, on one scale for every rarity", () => {
    const cards = [owned(ARCHERS, 2, 16), owned(MINIONS, 1, 8), owned(BABY_DRAGON, 3, 11)];
    expect(swap("hitsAir", ONE_AIR, cards)?.add).toBe(MINIONS);
  });

  it("goes to the lower card ID in a tie", () => {
    expect(swap("hitsAir", ONE_AIR, [owned(MINIONS), owned(ARCHERS)])?.add).toBe(ARCHERS);
  });

  it("fills the role, is owned and is not in the deck already", () => {
    expect(swap("hitsAir", ONE_AIR, [owned(MUSKETEER), owned(PRINCE)])).toBeNull();
    expect(swap("hitsAir", ONE_AIR, [])).toBeNull();
    expect(swap("tankKiller", swapped([MINI_PEKKA, 26000010]), [owned(PRINCE)])?.add).toBe(PRINCE);
    expect(
      swap("smallSpell", swapped([LOG, 26000010]), [owned(FIREBALL), owned(BARREL)])?.add,
    ).toBe(BARREL);
  });

  it("is a big spell or, beside a small one, a second small one", () => {
    const small = swapped([FIREBALL, 26000010]);
    expect(swap("secondSpell", small, [owned(BARREL), owned(FIREBALL, 1)])?.add).toBe(BARREL);
    const none = swapped([FIREBALL, 26000010], [LOG, 26000013]);
    expect(swap("secondSpell", none, [owned(BARREL), owned(FIREBALL, 1)])?.add).toBe(FIREBALL);
  });

  it("has its name and cost stored", () => {
    const cost = (id: number) => (id === ARCHERS ? null : costOf(id));
    expect(swap("hitsAir", ONE_AIR, [owned(ARCHERS), owned(MINIONS, 5)], cost)?.add).toBe(MINIONS);
  });
});

describe("the card to remove (FR-016)", () => {
  const remove = (cost = costOf, deck = ONE_AIR) =>
    swap("hitsAir", deck, [owned(ARCHERS)], cost)?.remove;
  /** The cost each card really has, except these. */
  const costing = (changes: Record<number, number | null>) => (id: number) =>
    id in changes ? (changes[id] ?? null) : costOf(id);

  it("is the closest in elixir, then the lower card ID", () => {
    // Knight and Cannon both cost 3, as Archers do.
    expect(remove()).toBe(KNIGHT);
    expect(remove(costing({ [KNIGHT]: 5 }))).toBe(CANNON);
    expect(remove(costing({ [KNIGHT]: 5, [CANNON]: 6 }))).toBe(GOBLINS);
  });

  it("is never a win condition, one that fills the gap, or one whose loss opens another", () => {
    // Every other card costs far more: only these could be chosen, and none may be.
    const far = costing({ [KNIGHT]: 9, [GOBLINS]: 9, [CANNON]: 8 });
    // Not Musketeer (hits air), Mini P.E.K.K.A (tank killer), Hog Rider, Fireball or The Log.
    expect(remove(far)).toBe(CANNON);
  });

  it("may be the building, which is optional", () => {
    const deck = [CANNON, MUSKETEER, MINI_PEKKA, HOG, FIREBALL, LOG];
    expect(remove(costOf, deck)).toBe(CANNON);
  });

  it("may have a role another card also has", () => {
    const deck = [MUSKETEER, MINI_PEKKA, PRINCE, HOG, FIREBALL, LOG, ARROWS];
    // With two tank killers and two small spells beside a big one, one of each can go.
    expect(remove(costOf, deck)).toBe(ARROWS);
  });

  it("has its cost stored", () => {
    expect(remove(costing({ [KNIGHT]: null }))).toBe(CANNON);
  });

  it("leaves no swap when none can go", () => {
    expect(remove(costOf, [MUSKETEER, MINI_PEKKA, HOG, GOLEM, FIREBALL, LOG])).toBeUndefined();
  });
});
