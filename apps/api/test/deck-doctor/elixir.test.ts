import { describe, expect, it } from "vitest";
import { averageElixir } from "../../src/deck-doctor/elixir";

describe("averageElixir", () => {
  it("is the mean of the costs", () => {
    expect(averageElixir([4, 4, 1, 1, 2, 3, 4, 2])).toBe(2.625);
  });
  it("leaves out a card with no cost, but counts one that costs 0", () => {
    expect(averageElixir([4, null, 2])).toBe(3);
    expect(averageElixir([4, 0])).toBe(2);
  });
  it("is null with no known cost", () => {
    expect(averageElixir([null, null])).toBeNull();
    expect(averageElixir([])).toBeNull();
  });
});
