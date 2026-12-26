// A GET /api/today body for tests: every panel without data unless given.
import type { Today } from "@/lib/use-today";

export const NOW = "2026-12-10T12:00:00.000Z";
/** Freshness fields of a panel fetched at 11:45 UTC. */
export const FRESH = { fetchedAt: "2026-12-10T11:45:00.000Z", stale: false } as const;

export function todayBody(panels: Partial<Today> = {}): Today {
  const none = { status: "no_data" } as const;
  return {
    generatedAt: NOW,
    war: none,
    race: none,
    trophies: none,
    record: none,
    lastBattles: none,
    nemesis: none,
    ukRank: none,
    headline: none,
    ...panels,
  };
}
