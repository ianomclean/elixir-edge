// Profile snapshots (FR-008): the owner's profile at a point in time, append-only. Only the
// fields data-model.md lists: no name, no clan.
import { z } from "zod";
import { StoredCardSchema, toStoredCards } from "../battles/normalise";
import { normaliseTag } from "./client";
import type { Player } from "./schemas";

/** One card of the collection, as stored in profile_snapshot.cards. */
const CollectionCardSchema = z.strictObject({
  id: z.number().int(),
  level: z.number().int(),
  maxLevel: z.number().int(),
  evolutionLevel: z.number().int().nullable(),
});

export const SnapshotSchema = z.strictObject({
  playerTag: z.string(),
  takenAt: z.iso.datetime(),
  trophies: z.number().int(),
  bestTrophies: z.number().int(),
  polLeagueNumber: z.number().int().nullable(),
  polTrophies: z.number().int().nullable(),
  polRank: z.number().int().nullable(),
  currentDeck: z.array(StoredCardSchema),
  cards: z.array(CollectionCardSchema),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

/** The snapshot row for a validated profile, taken at the response's fetch time. */
export function normaliseProfile(player: Player, takenAt: string): Snapshot {
  const pol = player.currentPathOfLegendSeasonResult;
  return SnapshotSchema.parse({
    playerTag: normaliseTag(player.tag),
    takenAt,
    trophies: player.trophies,
    bestTrophies: player.bestTrophies,
    polLeagueNumber: pol?.leagueNumber ?? null,
    polTrophies: pol?.trophies ?? null,
    polRank: pol?.rank ?? null,
    currentDeck: toStoredCards(player.currentDeck),
    cards: player.cards.map((card) => ({
      id: card.id,
      level: card.level,
      maxLevel: card.maxLevel,
      evolutionLevel: card.evolutionLevel ?? null,
    })),
  });
}

/** Appends a snapshot; false when one with the same player and time exists (left unchanged). */
export async function storeSnapshot(db: D1Database, row: Snapshot): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT INTO profile_snapshot (player_tag, taken_at, trophies, best_trophies,
         pol_league_number, pol_trophies, pol_rank, current_deck, cards)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (player_tag, taken_at) DO NOTHING`,
    )
    .bind(
      row.playerTag,
      row.takenAt,
      row.trophies,
      row.bestTrophies,
      row.polLeagueNumber,
      row.polTrophies,
      row.polRank,
      JSON.stringify(row.currentDeck),
      JSON.stringify(row.cards),
    )
    .run();
  return result.meta.changes > 0;
}
