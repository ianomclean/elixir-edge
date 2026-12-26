// How far the clan has moved in the UK ranking since midnight UK time
// (specs/003-today-screen FR-012). Rank 1 is the top, so a lower number is up.

export interface RankMovement {
  direction: "up" | "down" | "same" | "new";
  places: number;
}

/** `before`: the rank at midnight, or null when the clan wasn't listed then. */
export function rankMovement(before: number | null, now: number): RankMovement {
  if (before === null) return { direction: "new", places: 0 };
  if (before === now) return { direction: "same", places: 0 };
  return { direction: now < before ? "up" : "down", places: Math.abs(before - now) };
}
