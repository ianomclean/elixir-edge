// The clan and members sync job (F2 US2, US3; contracts/sync-jobs.md; research.md R4). Fetches the
// clan profile and the member list independently; whatever validates is stored. Appends a clan
// snapshot, and from an accepted member list applies the membership plan: joins, name changes and
// member snapshots. Never logs a body, name or tag.
import type { ClanSyncMessage } from "../env";
import { normaliseTag, type GameApiClient } from "./client";
import { planMembership, type AcceptedPlan, type CurrentMember } from "./membership";
import { keepRaw } from "./raw-store";
import type { Clan } from "./schemas";
import { fetchStep, prepareF2, runSyncJob, type F2Deps, type F2Env, type JobRun } from "./sync-run";

export interface ClanSyncSummary extends Record<string, unknown> {
  membersListed: number | null;
  membersJoined: number | null;
  membersLeft: number | null;
}

/** Appends a clan snapshot; an existing one for the same time is left unchanged. */
export async function storeClanSnapshot(
  db: D1Database,
  clanTag: string,
  clan: Clan,
  takenAt: string,
) {
  await db
    .prepare(
      `INSERT INTO clan_snapshot (clan_tag, taken_at, name, clan_score, clan_war_trophies,
         member_count) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (clan_tag, taken_at) DO NOTHING`,
    )
    .bind(clanTag, takenAt, clan.name, clan.clanScore, clan.clanWarTrophies, clan.members)
    .run();
}

/** Applies an accepted plan in one batch (all or nothing). */
export async function applyPlan(db: D1Database, plan: AcceptedPlan): Promise<void> {
  const statements = [
    ...plan.joins.map((j) =>
      db
        .prepare(
          `INSERT INTO clan_member (tag, name, first_seen_at, left_at) VALUES (?, ?, ?, NULL)
           ON CONFLICT (tag) DO NOTHING`,
        )
        .bind(j.tag, j.name, j.firstSeenAt),
    ),
    ...plan.leaves.map((l) =>
      db
        .prepare("UPDATE clan_member SET left_at = ? WHERE tag = ? AND left_at IS NULL")
        .bind(l.leftAt, l.tag),
    ),
    ...plan.rejoins.map((tag) =>
      db.prepare("UPDATE clan_member SET left_at = NULL WHERE tag = ?").bind(tag),
    ),
    ...plan.renames.map((r) =>
      db.prepare("UPDATE clan_member SET name = ? WHERE tag = ?").bind(r.name, r.tag),
    ),
    ...plan.snapshots.map((s) =>
      db
        .prepare(
          `INSERT INTO member_snapshot (tag, taken_at, role, trophies, donations, last_seen)
           VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (tag, taken_at) DO NOTHING`,
        )
        .bind(s.tag, s.takenAt, s.role, s.trophies, s.donations, s.lastSeen),
    ),
  ];
  if (statements.length > 0) await db.batch(statements);
}

async function currentMembers(db: D1Database): Promise<CurrentMember[]> {
  const { results } = await db
    .prepare("SELECT tag, name, left_at AS leftAt FROM clan_member")
    .all<CurrentMember>();
  return results;
}

async function syncMembers(
  run: JobRun<ClanSyncSummary>,
  api: GameApiClient,
  clanTag: string,
  ownerTag: string,
): Promise<void> {
  const result = await fetchStep(run, "members", clanTag, () => api.fetchClanMembers(clanTag));
  if (!result) return;
  const list = result.data.items;
  if (!list.some((m) => normaliseTag(m.tag) === ownerTag)) {
    run.log("warn", "clan_sync.owner_not_listed", {});
  }
  const plan = planMembership({
    list,
    current: await currentMembers(run.db),
    ownerTag,
    fetchedAt: result.fetchedAt,
  });
  if (!plan.accepted) {
    // Nothing about membership is stored from an implausible list (FR-013).
    run.log("warn", "clan_sync.implausible_member_list", {
      listed: plan.listed,
      previous: plan.previous,
    });
    run.fail({ kind: "implausible_member_list", endpoint: "members" });
    return;
  }
  await applyPlan(run.db, plan);
  await keepRaw(run.db, {
    endpoint: "members",
    tag: clanTag,
    fetchedAt: result.fetchedAt,
    raw: result.raw,
  });
  run.summary.membersListed = list.length;
  run.summary.membersJoined = plan.joins.length;
  run.summary.membersLeft = plan.leaves.length;
}

export async function runClanSync(env: F2Env, message: ClanSyncMessage, deps: F2Deps = {}) {
  const now = deps.now ?? (() => new Date());
  const ready = prepareF2(env, deps);
  const summary: ClanSyncSummary = { membersListed: null, membersJoined: null, membersLeft: null };
  return runSyncJob(
    env.DB,
    {
      kind: "clan-sync",
      scheduledTime: message.scheduledTime,
      now,
      summary,
      ...("kind" in ready ? { prepareFailure: ready } : {}),
    },
    async (run) => {
      if ("kind" in ready) return;
      const { api, clanTag } = ready;
      const clan = await fetchStep(run, "clan", clanTag, () => api.fetchClan(clanTag));
      if (clan) {
        await storeClanSnapshot(run.db, clanTag, clan.data, clan.fetchedAt);
        await keepRaw(run.db, {
          endpoint: "clan",
          tag: clanTag,
          fetchedAt: clan.fetchedAt,
          raw: clan.raw,
        });
      }
      await syncMembers(run, api, clanTag, normaliseTag(env.CR_PLAYER_TAG));
    },
  );
}
