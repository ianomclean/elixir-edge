// Pure helpers for the deck doctor's rules: counted battles made by hand. No D1, so the mutation
// tests can use them too.
import type { CountedBattle } from "../../src/deck-doctor/records";
import type { DoctorData, StoredCard } from "../../src/deck-doctor/views";

/** A stored card with no pictures. */
export const storedCard = (name: string, elixirCost: number | null): StoredCard => ({
  name,
  elixirCost,
  picture: null,
  pictureEvolution: null,
  pictureHero: null,
});

let row = 0;

/** A counted battle, one hour after the last one built unless `time` is given. */
export function counted(overrides: Partial<CountedBattle> = {}): CountedBattle {
  row += 1;
  return {
    row,
    time: new Date(Date.UTC(2026, 0, 5) + row * 3_600_000).toISOString(),
    result: "win",
    mode: "ladder_pol",
    deck: "1-2-3-4-5-6-7-8",
    opponentCards: [11, 12, 13, 14, 15, 16, 17, 18],
    levelGap: 0,
    ...overrides,
  };
}

/** `n` battles of which the first `losses` were lost and the next `draws` drawn. */
export const someBattles = (
  n: number,
  losses: number,
  overrides: Partial<CountedBattle> = {},
  draws = 0,
): CountedBattle[] =>
  Array.from({ length: n }, (_, i) =>
    counted({ result: i < losses ? "loss" : i < losses + draws ? "draw" : "win", ...overrides }),
  );

/** What a deck's view is worked out from: these battles, and nothing else stored. */
export function doctorData(
  battles: CountedBattle[],
  overrides: Partial<DoctorData> = {},
): DoctorData {
  // As stored battles are read: newest first.
  const counted = battles.toSorted((a, b) => (a.time < b.time ? 1 : -1));
  return {
    battles: { played: counted, counted },
    cards: new Map(),
    sample: null,
    owned: [],
    now: new Date("2026-12-10T12:00:00.000Z"),
    ...overrides,
  };
}
