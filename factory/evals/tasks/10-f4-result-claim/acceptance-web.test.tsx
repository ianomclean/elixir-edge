import { describe, expect, it } from "vitest";
import { claimTitle } from "./deck-doctor";

describe("the titles of result claims", () => {
  it.each([
    ["result:win", "Battles you won"],
    ["result:loss", "Battles you lost"],
    ["result:draw", "Battles you drew"],
    ["level:under", "Your cards lower"],
  ])("%s", (claim, title) => {
    expect(claimTitle({ claim, card: null })).toBe(title);
  });
});
