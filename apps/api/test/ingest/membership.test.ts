import { describe, expect, it } from "vitest";
import { planMembership, type CurrentMember } from "../../src/ingest/membership";
import { ClanMembersSchema } from "../../src/ingest/schemas";
import { apiTime, member, memberList, memberName, memberTag, OWNER_TAG } from "../support/f2";

// planMembership (research.md R4): an accepted member list → joins, renames and snapshots.
const T = "2026-12-10T12:00:00.000Z";
const list = (text: string) => ClanMembersSchema.parse(JSON.parse(text)).items;
const known = (n: number, overrides: Partial<CurrentMember> = {}): CurrentMember => ({
  tag: memberTag(n),
  name: memberName(n),
  leftAt: null,
  ...overrides,
});
const ownerRow: CurrentMember = { tag: OWNER_TAG, name: "Test Player 001", leftAt: null };

describe("planMembership: joins, names and snapshots (US2)", () => {
  it("records a player listed for the first time as a member from the fetch time (US2 AS 4)", () => {
    const plan = planMembership({
      list: list(memberList(2)),
      current: [ownerRow, known(0)],
      ownerTag: OWNER_TAG,
      fetchedAt: T,
    });
    expect(plan.accepted).toBe(true);
    if (!plan.accepted) return;
    expect(plan.joins).toEqual([{ tag: memberTag(1), name: memberName(1), firstSeenAt: T }]);
  });

  it("updates a changed name once, on the member record only (US2 AS 2)", () => {
    const renamed = JSON.stringify({ items: [member(0, { name: "Test Player 999" })] });
    const plan = planMembership({
      list: list(renamed),
      current: [known(0)],
      ownerTag: OWNER_TAG,
      fetchedAt: T,
    });
    if (!plan.accepted) throw new Error("expected accepted");
    expect(plan.renames).toEqual([{ tag: memberTag(0), name: "Test Player 999" }]);
    expect(JSON.stringify(plan.snapshots)).not.toMatch(/Test Player/);
  });

  it("gives one snapshot per listed member with exactly tag, role, trophies, donations and last seen (US2 AS 1)", () => {
    const text = JSON.stringify({
      items: [
        member(0, {
          role: "elder",
          trophies: 9000,
          donations: 42,
          lastSeen: apiTime("2026-12-10T11:30:00.000Z"),
        }),
      ],
    });
    const plan = planMembership({
      list: list(text),
      current: [],
      ownerTag: OWNER_TAG,
      fetchedAt: T,
    });
    if (!plan.accepted) throw new Error("expected accepted");
    expect(plan.snapshots).toEqual([
      {
        tag: memberTag(0),
        takenAt: T,
        role: "elder",
        trophies: 9000,
        donations: 42,
        lastSeen: "2026-12-10T11:30:00.000Z",
      },
    ]);
  });

  it("plans no join or rename for a known, unchanged member, only its snapshot", () => {
    const plan = planMembership({
      list: list(JSON.stringify({ items: [member(0)] })),
      current: [known(0)],
      ownerTag: OWNER_TAG,
      fetchedAt: T,
    });
    if (!plan.accepted) throw new Error("expected accepted");
    expect(plan.joins).toEqual([]);
    expect(plan.renames).toEqual([]);
    expect(plan.snapshots).toHaveLength(1);
  });
});
