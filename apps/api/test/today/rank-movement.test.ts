import { describe, expect, it } from "vitest";
import { rankMovement } from "../../src/today/rank-movement";

describe("rankMovement (FR-012)", () => {
  it.each([
    [121, 119, { direction: "up", places: 2 }],
    [119, 121, { direction: "down", places: 2 }],
    [119, 119, { direction: "same", places: 0 }],
    [null, 990, { direction: "new", places: 0 }],
  ])("from %s to %i", (before, now, expected) => {
    expect(rankMovement(before, now)).toEqual(expected);
  });
});
