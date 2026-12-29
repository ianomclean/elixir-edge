import { describe, expect, it } from "vitest";
import { shownCard, shownDeck } from "../../src/deck-doctor/views";
import { storedCard } from "../support/doctor";

const pictures = { picture: "standard", pictureEvolution: "evolution", pictureHero: null };
const cards = new Map([[1, { ...storedCard("Knight", 3), ...pictures }]]);

describe("a card as shown (FR-004)", () => {
  it("has its cost and the picture for its slot", () => {
    expect(shownCard(cards, 1)).toEqual({
      id: 1,
      name: "Knight",
      elixirCost: 3,
      picture: "standard",
    });
    expect(shownCard(cards, 1, "evolution").picture).toBe("evolution");
  });

  it("has its standard picture when the slot has none", () => {
    expect(shownCard(cards, 1, "hero").picture).toBe("standard");
  });

  it("has no name, cost or picture before it is stored", () => {
    expect(shownCard(cards, 2, "hero")).toEqual({
      id: 2,
      name: null,
      elixirCost: null,
      picture: null,
    });
  });

  it("is so in a whole deck, each in its slot", () => {
    const deck = shownDeck(cards, "1e-2-3-4-5-6-7-8h");
    expect(deck[0]).toMatchObject({ id: 1, slot: "evolution", picture: "evolution" });
    expect(deck[7]).toMatchObject({ id: 8, slot: "hero" });
    expect(deck).toHaveLength(8);
    expect(shownDeck(cards, "x")).toEqual([]);
  });
});
