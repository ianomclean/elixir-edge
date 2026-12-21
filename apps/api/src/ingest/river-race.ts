// River race snapshots (F2 FR-007, FR-008, research.md R8): a validated current race → the rows
// data-model.md allows. Clan-level figures for every clan; tag, fame and decks used for the synced
// clan's participants only. No participant name, and nothing about other clans' participants.
import { z } from "zod";
import { battleTimeToIso } from "../battles/battle-id";
import { normaliseTag } from "./client";
import type { CurrentRiverRace } from "./schemas";

export const RaceSnapshotRowSchema = z.strictObject({
  clanTag: z.string(),
  takenAt: z.iso.datetime(),
  periodType: z.string().min(1),
  periodIndex: z.number().int().nullable(),
});

export const RaceClanRowSchema = z.strictObject({
  clanTag: z.string(),
  name: z.string(),
  fame: z.number().int(),
  decksUsedToday: z.number().int().min(0),
  finishTime: z.iso.datetime().nullable(),
});

export const RaceParticipantRowSchema = z.strictObject({
  tag: z.string(),
  fame: z.number().int(),
  decksUsedToday: z.number().int().min(0),
  decksUsed: z.number().int().min(0),
});

export interface RaceRows {
  snapshot: z.infer<typeof RaceSnapshotRowSchema>;
  clans: z.infer<typeof RaceClanRowSchema>[];
  participants: z.infer<typeof RaceParticipantRowSchema>[];
}

type RaceClan = CurrentRiverRace["clan"];

/** The API's finish time, or null while the clan has not finished (a 1969/1970 placeholder). */
export function finishTimeOf(value: string | undefined): string | null {
  if (!value || /^19[67]\d/.test(value)) return null;
  return battleTimeToIso(value);
}

/** The rows for one validated current race, taken at `takenAt`. */
export function normaliseRace(race: CurrentRiverRace, clanTag: string, takenAt: string): RaceRows {
  const synced = normaliseTag(clanTag);
  const seen = new Set<string>();
  const clans: RaceClan[] = [];
  for (const clan of [race.clan, ...race.clans]) {
    const tag = normaliseTag(clan.tag);
    if (seen.has(tag)) continue;
    seen.add(tag);
    clans.push(clan);
  }
  const own = clans.find((c) => normaliseTag(c.tag) === synced);
  return {
    snapshot: RaceSnapshotRowSchema.parse({
      clanTag: synced,
      takenAt,
      periodType: race.periodType,
      periodIndex: race.periodIndex ?? null,
    }),
    clans: clans.map((clan) =>
      RaceClanRowSchema.parse({
        clanTag: normaliseTag(clan.tag),
        name: clan.name,
        fame: clan.fame,
        decksUsedToday: clan.participants.reduce((sum, p) => sum + (p.decksUsedToday ?? 0), 0),
        finishTime: finishTimeOf(clan.finishTime),
      }),
    ),
    participants: (own?.participants ?? []).map((p) =>
      RaceParticipantRowSchema.parse({
        tag: normaliseTag(p.tag),
        fame: p.fame,
        decksUsedToday: p.decksUsedToday ?? 0,
        decksUsed: p.decksUsed,
      }),
    ),
  };
}

/** A snapshot for a clan that is in no river race (spec edge case). */
export const noRaceRows = (clanTag: string, takenAt: string): RaceRows => ({
  snapshot: { clanTag: normaliseTag(clanTag), takenAt, periodType: "none", periodIndex: null },
  clans: [],
  participants: [],
});

/**
 * Appends a snapshot with its clans and participants in one batch, the children finding the
 * snapshot by its natural key (SQLite needs a WHERE in INSERT … SELECT … ON CONFLICT, hence
 * `WHERE true`).
 * False when a snapshot for the same clan and time exists; it is left unchanged.
 */
export async function storeRaceSnapshot(db: D1Database, rows: RaceRows): Promise<boolean> {
  const { snapshot: s } = rows;
  const key = [s.clanTag, s.takenAt] as const;
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO race_snapshot (clan_tag, taken_at, period_type, period_index)
         VALUES (?, ?, ?, ?) ON CONFLICT (clan_tag, taken_at) DO NOTHING`,
      )
      .bind(s.clanTag, s.takenAt, s.periodType, s.periodIndex),
    ...rows.clans.map((c) =>
      db
        .prepare(
          `INSERT INTO race_clan (snapshot_id, clan_tag, name, fame, decks_used_today, finish_time)
           SELECT (SELECT id FROM race_snapshot WHERE clan_tag = ? AND taken_at = ?),
             ?, ?, ?, ?, ? WHERE true ON CONFLICT DO NOTHING`,
        )
        .bind(...key, c.clanTag, c.name, c.fame, c.decksUsedToday, c.finishTime),
    ),
    ...rows.participants.map((p) =>
      db
        .prepare(
          `INSERT INTO race_participant (snapshot_id, tag, fame, decks_used_today, decks_used)
           SELECT (SELECT id FROM race_snapshot WHERE clan_tag = ? AND taken_at = ?),
             ?, ?, ?, ? WHERE true ON CONFLICT DO NOTHING`,
        )
        .bind(...key, p.tag, p.fame, p.decksUsedToday, p.decksUsed),
    ),
  ]);
  return (inserted?.meta.changes ?? 0) > 0;
}
