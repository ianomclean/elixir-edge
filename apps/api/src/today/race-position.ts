// The clan's position in the river race (specs/003-today-screen FR-006, research.md R4): finished
// clans first, earliest finish first; then the rest by fame. Equal clans share a position.

export interface RacingClan {
  clanTag: string;
  fame: number;
  finishTime: string | null;
}

/** Negative when `a` is ahead of `b`, 0 when they share a position. */
function compare(a: RacingClan, b: RacingClan): number {
  if (a.finishTime !== null && b.finishTime !== null) {
    return Date.parse(a.finishTime) - Date.parse(b.finishTime);
  }
  if (a.finishTime !== null) return -1;
  if (b.finishTime !== null) return 1;
  return b.fame - a.fame;
}

/** The clans in race order. Those that share a position are in the order of their tags. */
export const inRaceOrder = <C extends RacingClan>(clans: readonly C[]): C[] =>
  clans.toSorted((a, b) => compare(a, b) || (a.clanTag < b.clanTag ? -1 : 1));

export type RacePosition =
  | { position: number; joint: boolean; clans: number }
  /** Nobody has moved yet: every clan is on 0 fame. */
  | { position: null; clans: number };

/** Null when the clan isn't among `clans`. */
export function racePosition(clans: readonly RacingClan[], clanTag: string): RacePosition | null {
  const ours = clans.find((c) => c.clanTag === clanTag);
  if (!ours) return null;
  if (clans.every((c) => c.fame === 0 && c.finishTime === null)) {
    return { position: null, clans: clans.length };
  }
  return {
    position: 1 + clans.filter((c) => compare(c, ours) < 0).length,
    joint: clans.some((c) => c !== ours && compare(c, ours) === 0),
    clans: clans.length,
  };
}
