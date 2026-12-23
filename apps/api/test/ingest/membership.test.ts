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

describe("planMembership: leaves, inactivity, rejoins and plausibility (US3, FR-013)", () => {
  const plan = (text: string, current: CurrentMember[]) =>
    planMembership({ list: list(text), current, ownerTag: OWNER_TAG, fetchedAt: T });
  const accepted = (p: ReturnType<typeof planMembership>) => {
    if (!p.accepted) throw new Error("expected accepted");
    return p;
  };
  const daysBefore = (days: number) =>
    apiTime(new Date(Date.parse(T) - days * 86_400_000).toISOString());

  it("records a member missing from the list as having left at the fetch time (US3 AS 1)", () => {
    const p = accepted(plan(memberList(2, { skip: [1] }), [ownerRow, known(0), known(1)]));
    expect(p.leaves).toEqual([{ tag: memberTag(1), leftAt: T }]);
  });

  it("does not leave a member twice, nor re-leave a former member", () => {
    const p = accepted(
      plan(memberList(1), [ownerRow, known(0), known(1, { leftAt: "2026-12-01T00:00:00.000Z" })]),
    );
    expect(p.leaves).toEqual([]);
  });

  it("never records the owner as having left (US3 AS 6)", () => {
    const p = accepted(plan(memberList(2, { owner: false }), [ownerRow, known(0), known(1)]));
    expect(p.leaves).toEqual([]);
  });

  it("clears the leave time of a former member listed again (US3 AS 4)", () => {
    const p = accepted(
      plan(memberList(2), [ownerRow, known(0), known(1, { leftAt: "2026-11-01T00:00:00.000Z" })]),
    );
    expect(p.rejoins).toEqual([memberTag(1)]);
    expect(p.snapshots.map((s) => s.tag)).toContain(memberTag(1));
  });

  it("treats a listed member unseen for more than 90 days as having left, with no snapshot (US3 AS 8)", () => {
    const inactive = member(1, { lastSeen: daysBefore(91) });
    const p = accepted(plan(memberList(1, { extra: [inactive] }), [ownerRow, known(0), known(1)]));
    expect(p.leaves).toEqual([{ tag: memberTag(1), leftAt: T }]);
    expect(p.snapshots.map((s) => s.tag)).not.toContain(memberTag(1));
    expect(p.rejoins).toEqual([]);
  });

  it("keeps an inactive member's first leave time while they stay listed", () => {
    const inactive = member(1, { lastSeen: daysBefore(120) });
    const left = known(1, { leftAt: "2026-11-20T00:00:00.000Z" });
    const p = accepted(plan(memberList(1, { extra: [inactive] }), [ownerRow, known(0), left]));
    expect(p.leaves).toEqual([]);
    expect(p.rejoins).toEqual([]);
  });

  it("creates no record for an inactive player listed for the first time", () => {
    const p = accepted(
      plan(memberList(0, { extra: [member(5, { lastSeen: daysBefore(100) })] }), [ownerRow]),
    );
    expect(p.joins).toEqual([]);
    expect(p.snapshots.map((s) => s.tag)).toEqual([OWNER_TAG]);
  });

  it("counts a member seen exactly 90 days ago as active", () => {
    const edge = member(1, { lastSeen: daysBefore(90) });
    const p = accepted(plan(memberList(1, { extra: [edge] }), [ownerRow, known(0), known(1)]));
    expect(p.leaves).toEqual([]);
  });

  it.each([
    ["empty", 0],
    ["under half the previous 40", 15],
  ])("refuses a list that is %s: nobody leaves (US3 AS 7)", (_name, size) => {
    const current = [ownerRow, ...Array.from({ length: 39 }, (_, n) => known(n))];
    const text = size === 0 ? JSON.stringify({ items: [] }) : memberList(size - 1);
    expect(plan(text, current)).toEqual({ accepted: false, listed: size, previous: 40 });
  });

  it("accepts a list of exactly half the previous members", () => {
    const current = [ownerRow, ...Array.from({ length: 39 }, (_, n) => known(n))];
    expect(plan(memberList(19), current).accepted).toBe(true);
  });

  it("accepts any non-empty first list", () => {
    expect(plan(memberList(0), []).accepted).toBe(true);
  });
});
