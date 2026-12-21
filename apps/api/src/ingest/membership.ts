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
  snapshots: MemberSnapshotRow[];
}

/** A list refused as implausible: nothing about membership may be stored from it (FR-013). */
export interface RefusedPlan {
  accepted: false;
  listed: number;
  previous: number;
}

export type MembershipPlan = AcceptedPlan | RefusedPlan;

export function planMembership(input: MembershipInput): MembershipPlan {
  const rows = new Map(input.current.map((m) => [m.tag, m]));
  const plan: AcceptedPlan = { accepted: true, joins: [], renames: [], snapshots: [] };
  for (const listed of input.list) {
    const tag = normaliseTag(listed.tag);
    const row = rows.get(tag);
    if (!row) {
      plan.joins.push({ tag, name: listed.name, firstSeenAt: input.fetchedAt });
    } else if (row.name !== listed.name) {
      plan.renames.push({ tag, name: listed.name });
    }
    plan.snapshots.push(
      MemberSnapshotRowSchema.parse({
        tag,
        takenAt: input.fetchedAt,
        role: listed.role,
        trophies: listed.trophies,
        donations: listed.donations,
        lastSeen: battleTimeToIso(listed.lastSeen),
      }),
    );
  }
  return plan;
}
