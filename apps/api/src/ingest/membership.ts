// Membership from a validated member list (F2 FR-004, FR-013, research.md R4). Pure: no I/O. The
// plan says who joined, whose name changed and which snapshots to append; the clan sync applies
// it. Names go to the member record only, never to a snapshot.
import { z } from "zod";
import { battleTimeToIso } from "../battles/battle-id";
import { normaliseTag } from "./client";
import type { ClanMembers } from "./schemas";

export const MemberSnapshotRowSchema = z.strictObject({
  tag: z.string(),
  takenAt: z.iso.datetime(),
  role: z.string(),
  trophies: z.number().int(),
  donations: z.number().int(),
  lastSeen: z.iso.datetime(),
});
export type MemberSnapshotRow = z.infer<typeof MemberSnapshotRowSchema>;

/** A clan_member row as the plan needs it. */
export interface CurrentMember {
  tag: string;
  name: string;
  leftAt: string | null;
}

export interface MembershipInput {
  list: ClanMembers["items"];
  /** Every clan_member row: current and former members. */
  current: readonly CurrentMember[];
  ownerTag: string;
  fetchedAt: string;
}

export interface AcceptedPlan {
  accepted: true;
  joins: { tag: string; name: string; firstSeenAt: string }[];
  renames: { tag: string; name: string }[];
  /** Current members missing from the list, or inactive for more than 90 days (not the owner). */
  leaves: { tag: string; leftAt: string }[];
  /** Former members listed again and active: their leave time is cleared. */
  rejoins: string[];
  snapshots: MemberSnapshotRow[];
}

/** A list refused as implausible: nothing about membership may be stored from it (FR-013). */
export interface RefusedPlan {
  accepted: false;
  listed: number;
  previous: number;
}

export type MembershipPlan = AcceptedPlan | RefusedPlan;

/** A member unseen for longer than this is treated as having left (FR-013). */
export const INACTIVE_DAYS = 90;
const DAY_MS = 86_400_000;

/**
 * The membership plan for a validated member list (research.md R4). A list that is empty, or
 * under half the current members, is refused: nothing about membership may be stored from it.
 */
export function planMembership(input: MembershipInput): MembershipPlan {
  const owner = normaliseTag(input.ownerTag);
  const previous = input.current.filter((m) => m.leftAt === null).length;
  const listed = input.list.length;
  if (listed === 0 || (previous > 0 && listed < previous / 2)) {
    return { accepted: false, listed, previous };
  }

  const rows = new Map(input.current.map((m) => [m.tag, m]));
  const inactiveBefore = Date.parse(input.fetchedAt) - INACTIVE_DAYS * DAY_MS;
  const plan: AcceptedPlan = {
    accepted: true,
    joins: [],
    renames: [],
    leaves: [],
    rejoins: [],
    snapshots: [],
  };
  const seen = new Set<string>();
  for (const entry of input.list) {
    const tag = normaliseTag(entry.tag);
    seen.add(tag);
    const lastSeen = battleTimeToIso(entry.lastSeen);
    const row = rows.get(tag);
    if (tag !== owner && Date.parse(lastSeen) < inactiveBefore) {
      // Inactive: treated as having left from the first fetch that shows it; no new data.
      if (row?.leftAt === null) plan.leaves.push({ tag, leftAt: input.fetchedAt });
      continue;
    }
    if (!row) plan.joins.push({ tag, name: entry.name, firstSeenAt: input.fetchedAt });
    else {
      if (row.leftAt !== null) plan.rejoins.push(tag);
      if (row.name !== entry.name) plan.renames.push({ tag, name: entry.name });
    }
    plan.snapshots.push(
      MemberSnapshotRowSchema.parse({
        tag,
        takenAt: input.fetchedAt,
        role: entry.role,
        trophies: entry.trophies,
        donations: entry.donations,
        lastSeen,
      }),
    );
  }
  for (const row of input.current) {
    if (row.leftAt === null && row.tag !== owner && !seen.has(row.tag)) {
      plan.leaves.push({ tag: row.tag, leftAt: input.fetchedAt });
    }
  }
  return plan;
}

/**
 * Replay (research.md R7): the member snapshots an old list gives for players who still have a
 * member record. Never a join, leave or rename, so an old list can't change membership and a
 * deleted player's data never comes back.
 */
export function replaySnapshots(
  list: ClanMembers["items"],
  fetchedAt: string,
  known: ReadonlySet<string>,
  ownerTag: string,
): MemberSnapshotRow[] {
  const current = [...known].map((tag) => ({ tag, name: "", leftAt: null }));
  const plan = planMembership({ list, current, ownerTag, fetchedAt });
  if (!plan.accepted) return [];
  return plan.snapshots.filter((row) => known.has(row.tag));
}
