// Retention (research.md R10), run at the end of every battle-sync run:
// - raw and quarantined responses: deleted 30 days after fetch (FR-009, FR-018);
// - other players' tags: set to NULL 90 days after the battle was stored (FR-017, constitution XII);
// - sync_run rows: deleted after 90 days.
// Times are UTC ISO-8601 text, so string comparison orders them.
import { deleteExpiredResponses } from "./raw-store";

const DAY_MS = 86_400_000;
export const RAW_RETENTION_DAYS = 30;
export const TAG_RETENTION_DAYS = 90;
export const RUN_RETENTION_DAYS = 90;

const cutoff = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();

export interface RetentionResult {
  raw: number;
  quarantined: number;
  tagsRemoved: number;
  runs: number;
}

export async function runRetention(db: D1Database, now: Date): Promise<RetentionResult> {
  const { raw, quarantined } = await deleteExpiredResponses(db, cutoff(now, RAW_RETENTION_DAYS));
  const [tags, runs] = await db.batch([
    db
      .prepare(
        `UPDATE battle_player SET tag = NULL
         WHERE role != 'owner' AND tag IS NOT NULL
           AND battle_id IN (SELECT battle_id FROM battle WHERE stored_at < ?)`,
      )
      .bind(cutoff(now, TAG_RETENTION_DAYS)),
    db
      .prepare("DELETE FROM sync_run WHERE COALESCE(started_at, scheduled_time) < ?")
      .bind(cutoff(now, RUN_RETENTION_DAYS)),
  ]);
  return {
    raw,
    quarantined,
    tagsRemoved: tags?.meta.changes ?? 0,
    runs: runs?.meta.changes ?? 0,
  };
}
