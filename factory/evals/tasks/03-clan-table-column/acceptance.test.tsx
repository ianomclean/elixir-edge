import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ClanTable } from "./ClanTable";

afterEach(cleanup);

const member = (n: number, trophies: number, warDecksToday: number | null) => ({
  tag: `#PQLL0${String(n)}`,
  name: `Test Player 70${String(n)}`,
  trophies,
  donations: 10,
  warDecksToday,
});

const cells = (row: HTMLElement) =>
  [
    ...within(row).queryAllByRole("columnheader"),
    ...within(row).queryAllByRole("rowheader"),
    ...within(row).queryAllByRole("cell"),
  ].map((c) => c.textContent.trim());

describe("the clan table's War decks today column", () => {
  it("is last, and shows decks used, none used and not known", () => {
    render(<ClanTable members={[member(0, 7000, 0), member(1, 9000, 3), member(2, 8000, null)]} />);
    expect(screen.getAllByRole("row").map(cells)).toEqual([
      ["Player", "Trophies", "Donations", "War decks today"],
      ["Test Player 701", "9,000", "10", "3 of 4"],
      ["Test Player 702", "8,000", "10", "Not known"],
      ["Test Player 700", "7,000", "10", "0 of 4"],
    ]);
  });
});
