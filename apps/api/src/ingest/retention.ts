// Retention (F1 research.md R10, F2 research.md R6):
// - raw and quarantined responses: deleted 30 days after fetch (F1 FR-009, FR-018; F2 FR-015);
// - departed members (left more than 90 days ago, never the owner): member record, snapshots and
//   race participation deleted; their battles deleted unless a keeper also played, in which case
//   only their tag is removed (F2 FR-014, constitution XII);
// - other tags: set to NULL 90 days after the battle was stored, except clan members' (F2 FR-012);
// - race participation of players never recorded as members: deleted 90 days after the snapshot;
// - UK ranking records: deleted once 48 hours old (F3 FR-015);
// - sync_run rows: deleted after 90 days.
// Times are UTC ISO-8601 text, so string comparison orders them. Logs counts only, never a tag.
import { normaliseTag } from "./client";
import { deleteExpiredResponses } from "./raw-store";

const DAY_MS = 86_400_000;
export const RAW_RETENTION_DAYS = 30;
export const TAG_RETENTION_DAYS = 90;
export const RUN_RETENTION_DAYS = 90;
/** Days after leaving the clan before a member's data is deleted (constitution XII). */
export const MEMBER_RETENTION_DAYS = 90;
/** Nothing uses a ranking record older than the last midnight (F3 FR-015): 48 hours. */
export const RANKING_RETENTION_DAYS = 2;
/** D1 allows 100 bound parameters per statement. */
const IDS_PER_STATEMENT = 90;

const cutoff = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();

/** Ranking records fetched at or before this are 48 hours old. */
export const rankingCutoff = (now: Date) => cutoff(now, RANKING_RETENTION_DAYS);

export interface RetentionOptions {
  /**
   * The owner's tag. Required, so the 90-day deletion of departed members can't be skipped
   * silently: without a valid one retention refuses to run and deletes nothing.
   */
  ownerTag: string;
}

export interface RetentionResult {
  raw: number;
  quarantined: number;
  /** Tags set to NULL: departed members' and never-members' (after 90 days). */
  tagsRemoved: number;
  runs: number;
  membersDeleted: number;
  battlesDeleted: number;
  participantsDeleted: number;
  rankingsDeleted: number;
}

// Tags of members whose 90 days after leaving are over. Binds: cutoff, owner tag.
const EXPIRED =
  "SELECT tag FROM clan_member WHERE left_at IS NOT NULL AND left_at < ? AND tag != ?";

interface Departures {
  membersDeleted: number;
  battlesDeleted: number;
  tagsRemoved: number;
}

/**
 * Deletes the data of members who left more than 90 days ago (FR-014), in one batch. A battle is
 * kept, without the departed tag, when a keeper played in it: the owner, a current member or a
 * former member still within their 90 days. Otherwise it is deleted whole.
 */
async function deleteDepartures(
  db: D1Database,
  before: string,
  owner: string,
): Promise<Departures> {
  const expired = await db.prepare(EXPIRED).bind(before, owner).all<{ tag: string }>();
  if (expired.results.length === 0) return { membersDeleted: 0, battlesDeleted: 0, tagsRemoved: 0 };

  const doomed = await db
    .prepare(
      `SELECT DISTINCT bp.battle_id AS id FROM battle_player bp
       WHERE bp.tag IN (${EXPIRED})
         AND NOT EXISTS (
           SELECT 1 FROM battle_player k
           WHERE k.battle_id = bp.battle_id
             AND (k.role = 'owner'
               OR k.tag IN (SELECT tag FROM clan_member WHERE left_at IS NULL OR left_at >= ?)))`,
    )
    .bind(before, owner, before)
    .all<{ id: string }>();
  const ids = doomed.results.map((r) => r.id);

  const statements: D1PreparedStatement[] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_STATEMENT) {
    const chunk = ids.slice(i, i + IDS_PER_STATEMENT);
    const marks = chunk.map(() => "?").join(", ");
    statements.push(
      db.prepare(`DELETE FROM battle_player WHERE battle_id IN (${marks})`).bind(...chunk),
      db.prepare(`DELETE FROM battle WHERE battle_id IN (${marks})`).bind(...chunk),
    );
  }
  const tagIndex = statements.length;
  statements.push(
    db.prepare(`UPDATE battle_player SET tag = NULL WHERE tag IN (${EXPIRED})`).bind(before, owner),
    db.prepare(`DELETE FROM member_snapshot WHERE tag IN (${EXPIRED})`).bind(before, owner),
    db.prepare(`DELETE FROM race_participant WHERE tag IN (${EXPIRED})`).bind(before, owner),
    // Last: the statements above find the departed members through these rows.
    db
      .prepare("DELETE FROM clan_member WHERE left_at IS NOT NULL AND left_at < ? AND tag != ?")
      .bind(before, owner),
  );
  const results = await db.batch(statements);
  return {
    membersDeleted: results.at(-1)?.meta.changes ?? 0,
    battlesDeleted: ids.length,
    tagsRemoved: results[tagIndex]?.meta.changes ?? 0,
  };
}

export async function runRetention(
  db: D1Database,
  now: Date,
  options: RetentionOptions,
): Promise<RetentionResult> {
  // Checked before anything is deleted: a missing or invalid tag throws (InvalidTagError).
  // The runtime check also covers callers the type checker can't see (plain JS, a cast).
  const given: unknown = (options as Partial<RetentionOptions> | undefined)?.ownerTag;
  const owner = normaliseTag(typeof given === "string" ? given : "");
  const { raw, quarantined } = await deleteExpiredResponses(db, cutoff(now, RAW_RETENTION_DAYS));
  // Departures first: the tag rule below spares every tag that still has a clan_member row.
  const departures = await deleteDepartures(db, cutoff(now, MEMBER_RETENTION_DAYS), owner);
  const [tags, participants, runs, rankings] = await db.batch([
    db
      .prepare(
        `UPDATE battle_player SET tag = NULL
         WHERE role != 'owner' AND tag IS NOT NULL AND tag != ?
           AND tag NOT IN (SELECT tag FROM clan_member)
           AND battle_id IN (SELECT battle_id FROM battle WHERE stored_at < ?)`,
      )
      .bind(owner, cutoff(now, TAG_RETENTION_DAYS)),
    db
      .prepare(
        `DELETE FROM race_participant
         WHERE tag != ? AND tag NOT IN (SELECT tag FROM clan_member)
           AND snapshot_id IN (SELECT id FROM race_snapshot WHERE taken_at < ?)`,
      )
      .bind(owner, cutoff(now, MEMBER_RETENTION_DAYS)),
    db
      .prepare("DELETE FROM sync_run WHERE COALESCE(started_at, scheduled_time) < ?")
      .bind(cutoff(now, RUN_RETENTION_DAYS)),
    db.prepare("DELETE FROM clan_ranking WHERE fetched_at <= ?").bind(rankingCutoff(now)),
  ]);
  const result: RetentionResult = {
    raw,
    quarantined,
    tagsRemoved: departures.tagsRemoved + (tags?.meta.changes ?? 0),
    runs: runs?.meta.changes ?? 0,
    membersDeleted: departures.membersDeleted,
    battlesDeleted: departures.battlesDeleted,
    participantsDeleted: participants?.meta.changes ?? 0,
    rankingsDeleted: rankings?.meta.changes ?? 0,
  };
  console.log(JSON.stringify({ event: "retention.run", ...result }));
  return result;
}
