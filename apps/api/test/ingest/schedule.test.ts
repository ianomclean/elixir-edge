import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Env, JobMessage } from "../../src/env";
import {
  isWarDay,
  JobMessageSchema,
  MEMBER_BATTLE_JOB_SIZE,
  planJobs,
  scheduleJobs,
  type ScheduleState,
} from "../../src/jobs";
import { CLAN_TAG, clearF2Tables, memberTag, OWNER_TAG } from "../support/f2";
import { syncEnv } from "../support/sync";

// The scheduler (research.md R1–R3): which messages each 15-minute tick sends.
const at = (iso: string) => new Date(iso).getTime();
const kinds = (time: string, state: ScheduleState = { latestRace: null, members: [] }) =>
  planJobs(at(time), state).map((job) => job.message.kind);
const race = (periodType: string, takenAt: string) => ({ periodType, takenAt });

describe("isWarDay (FR-006)", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");

  it.each(["warDay", "colosseum", "somethingNew"])("%s is a war day", (period) => {
    expect(isWarDay(race(period, "2026-12-10T11:45:00.000Z"), now)).toBe(true);
  });

  it.each(["training", "none"])("%s is not a war day", (period) => {
    expect(isWarDay(race(period, "2026-12-10T11:45:00.000Z"), now)).toBe(false);
  });

  it("is a war day with no snapshot, or none from the last 2 hours (US1 AS 4)", () => {
    expect(isWarDay(null, now)).toBe(true);
    expect(isWarDay(race("training", "2026-12-10T09:59:59.999Z"), now)).toBe(true);
    expect(isWarDay(race("training", "2026-12-10T10:00:00.000Z"), now)).toBe(false);
  });
});

describe("planJobs: river race (US1 AS 3, 4; FR-005)", () => {
  const warDay = { latestRace: race("warDay", "2026-12-10T11:45:00.000Z"), members: [] };
  const training = { latestRace: race("training", "2026-12-10T11:00:00.000Z"), members: [] };

  it.each(["12:00", "12:15", "12:30", "12:45"])("on a war day fetches the race at %s", (hm) => {
    expect(kinds(`2026-12-10T${hm}:00.000Z`, warDay)).toContain("river-race-sync");
  });

  it("on a training day fetches it hourly, at minute 0 only", () => {
    expect(kinds("2026-12-10T12:00:00.000Z", training)).toContain("river-race-sync");
    for (const hm of ["12:15", "12:30", "12:45"]) {
      expect(kinds(`2026-12-10T${hm}:00.000Z`, training)).not.toContain("river-race-sync");
    }
  });

  it("with no recent snapshot fetches it every 15 minutes", () => {
    expect(kinds("2026-12-10T12:15:00.000Z")).toContain("river-race-sync");
  });

  it("always sends F1's battle-sync, once", () => {
    for (const hm of ["12:00", "12:15", "12:30", "12:45"]) {
      expect(kinds(`2026-12-10T${hm}:00.000Z`).filter((k) => k === "battle-sync")).toHaveLength(1);
    }
  });

  it("stamps every message with the tick's time", () => {
    for (const job of planJobs(at("2026-12-10T12:15:00.000Z"), { latestRace: null, members: [] })) {
      expect(job.message.scheduledTime).toBe("2026-12-10T12:15:00.000Z");
    }
  });
});

describe("planJobs: clan and members (FR-002)", () => {
  it.each([
    ["12:00", true],
    ["12:15", false],
    ["12:30", true],
    ["12:45", false],
  ])("at %s sends clan-sync: %s", (hm, expected) => {
    expect(kinds(`2026-12-10T${hm}:00.000Z`).includes("clan-sync")).toBe(expected);
  });
});

describe("planJobs: member battles (US4 AS 1; FR-010, research.md R3)", () => {
  const members = Array.from({ length: 23 }, (_, n) => memberTag(n));
  const plan = (time: string) =>
    planJobs(at(time), { latestRace: null, members }).filter(
      (job) => job.message.kind === "member-battle-sync",
    );

  it("splits 23 members into 3 jobs of at most 10, staggered 2 minutes apart, at even hours :15", () => {
    const jobs = plan("2026-12-10T12:15:00.000Z");
    expect(MEMBER_BATTLE_JOB_SIZE).toBe(10);
    expect(
      jobs.map((j) => (j.message.kind === "member-battle-sync" ? j.message.tags.length : 0)),
    ).toEqual([10, 10, 3]);
    expect(jobs.map((j) => j.delaySeconds ?? 0)).toEqual([0, 120, 240]);
    const all = jobs.flatMap((j) =>
      j.message.kind === "member-battle-sync" ? j.message.tags : [],
    );
    expect(all).toEqual(members);
  });

  it.each(["12:00", "12:30", "12:45", "13:15"])("sends none at %s", (hm) => {
    expect(plan(`2026-12-10T${hm}:00.000Z`)).toEqual([]);
  });

  it("sends none when there are no members", () => {
    expect(
      planJobs(at("2026-12-10T12:15:00.000Z"), { latestRace: null, members: [] }).map(
        (j) => j.message.kind,
      ),
    ).not.toContain("member-battle-sync");
  });

  it("accepts 1 to 10 tags in a message and rejects 0 or 11", () => {
    const body = (tags: string[]) => ({
      kind: "member-battle-sync",
      scheduledTime: "2026-12-10T12:15:00.000Z",
      tags,
    });
    expect(JobMessageSchema.safeParse(body(members.slice(0, 10))).success).toBe(true);
    expect(JobMessageSchema.safeParse(body(members.slice(0, 11))).success).toBe(false);
    expect(JobMessageSchema.safeParse(body([])).success).toBe(false);
    expect(JobMessageSchema.safeParse(body(["not a tag"])).success).toBe(false);
  });
});

describe("planJobs: race log (FR-009)", () => {
  it("sends race-log-sync once a day, at 11:45 UTC", () => {
    const day = Array.from({ length: 96 }, (_, i) =>
      new Date(at("2026-12-10T00:00:00.000Z") + i * 15 * 60_000).toISOString(),
    );
    const ticks = day.filter((time) => kinds(time).includes("race-log-sync"));
    expect(ticks).toEqual(["2026-12-10T11:45:00.000Z"]);
  });
});

describe("planJobs: F3 (specs/003-today-screen research.md R9)", () => {
  const day = Array.from({ length: 96 }, (_, i) =>
    new Date(at("2026-12-10T00:00:00.000Z") + i * 15 * 60_000).toISOString(),
  );
  const ticksOf = (kind: JobMessage["kind"]) =>
    day.filter((time) => kinds(time).includes(kind)).map((time) => time.slice(11, 16));

  it("fetches the UK clan ranking every hour, at minute 45 (FR-014)", () => {
    const ticks = ticksOf("clan-ranking-sync");
    expect(ticks).toHaveLength(24);
    expect(ticks.every((time) => time.endsWith(":45"))).toBe(true);
  });

  it("reads the news every 6 hours (FR-017)", () => {
    expect(ticksOf("news-sync")).toEqual(["03:15", "09:15", "15:15", "21:15"]);
  });

  it("fetches the card list once a day, at 05:15 UTC (FR-016)", () => {
    expect(ticksOf("card-list-sync")).toEqual(["05:15"]);
  });
});

describe("planJobs: F4 (specs/004-deck-doctor research.md R7)", () => {
  it("starts the top-deck sample once a day, at 07:15 UTC (FR-018)", () => {
    const day = Array.from({ length: 96 }, (_, i) =>
      new Date(at("2026-12-10T00:00:00.000Z") + i * 15 * 60_000).toISOString(),
    );
    const ticks = day.filter((time) => kinds(time).includes("top-deck-sample"));
    expect(ticks).toEqual(["2026-12-10T07:15:00.000Z"]);
  });

  it("accepts 1 to 10 tags in a batch, and no message without its counts", () => {
    const scheduledTime = "2026-12-10T07:15:00.000Z";
    const tags = Array.from({ length: 11 }, (_, n) => memberTag(n));
    const ok = (body: object) => JobMessageSchema.safeParse({ scheduledTime, ...body }).success;
    const batch = { kind: "top-deck-batch", batch: 1 };
    expect(ok({ ...batch, tags: tags.slice(0, 10) })).toBe(true);
    expect(ok({ ...batch, tags })).toBe(false);
    expect(ok({ ...batch, tags: [] })).toBe(false);
    expect(ok({ ...batch, tags: ["not a tag"] })).toBe(false);
    expect(ok({ ...batch, batch: 0, tags: tags.slice(0, 1) })).toBe(false);
    const finish = { kind: "top-deck-finish", batches: 1 };
    expect(ok({ ...finish, players: 5 })).toBe(true);
    expect(ok(finish)).toBe(false);
    expect(ok({ ...finish, players: 0 })).toBe(false);
    expect(ok({ kind: "top-deck-sample", tags })).toBe(false);
  });
});

describe("scheduleJobs", () => {
  beforeEach(clearF2Tables);

  async function tick(time: string) {
    const send = vi.fn<(message: JobMessage, options?: QueueSendOptions) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const jobsEnv: Env = { ...syncEnv(), JOBS: { send } as unknown as Queue<JobMessage> };
    await scheduleJobs(
      createScheduledController({ cron: "*/15 * * * *", scheduledTime: at(time) }),
      jobsEnv,
    );
    return send.mock.calls.map(([message]) => message.kind);
  }

  it("reads current members, never the owner or former members, for member battle jobs", async () => {
    for (const [tag, leftAt] of [
      [OWNER_TAG, null],
      [memberTag(0), null],
      [memberTag(1), "2026-12-01T00:00:00.000Z"],
      [memberTag(2), null],
    ] as const) {
      await env.DB.prepare(
        "INSERT INTO clan_member (tag, name, first_seen_at, left_at) VALUES (?, 'Test Player 700', ?, ?)",
      )
        .bind(tag, "2026-11-01T00:00:00.000Z", leftAt)
        .run();
    }
    const send = vi.fn<(message: JobMessage, options?: QueueSendOptions) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const jobsEnv: Env = { ...syncEnv(), JOBS: { send } as unknown as Queue<JobMessage> };
    await scheduleJobs(
      createScheduledController({
        cron: "*/15 * * * *",
        scheduledTime: at("2026-12-10T12:15:00.000Z"),
      }),
      jobsEnv,
    );
    const member = send.mock.calls.find(([m]) => m.kind === "member-battle-sync")?.[0];
    expect(member).toMatchObject({ tags: [memberTag(0), memberTag(2)] });
  });

  it("sends staggered jobs with their delay", async () => {
    for (let n = 0; n < 12; n++) {
      await env.DB.prepare(
        "INSERT INTO clan_member (tag, name, first_seen_at) VALUES (?, 'Test Player 700', ?)",
      )
        .bind(memberTag(n), "2026-11-01T00:00:00.000Z")
        .run();
    }
    const send = vi.fn<(message: JobMessage, options?: QueueSendOptions) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const jobsEnv: Env = { ...syncEnv(), JOBS: { send } as unknown as Queue<JobMessage> };
    await scheduleJobs(
      createScheduledController({
        cron: "*/15 * * * *",
        scheduledTime: at("2026-12-10T12:15:00.000Z"),
      }),
      jobsEnv,
    );
    const delays = send.mock.calls
      .filter(([m]) => m.kind === "member-battle-sync")
      .map(([, options]) => options?.delaySeconds);
    expect(delays).toEqual([undefined, 120]);
  });

  it("reads the latest race snapshot to decide the cadence", async () => {
    expect(await tick("2026-12-10T12:15:00.000Z")).toContain("river-race-sync");
    await env.DB.prepare(
      `INSERT INTO race_snapshot (clan_tag, taken_at, period_type, period_index)
       VALUES (?, '2026-12-10T12:00:00.000Z', 'training', 1)`,
    )
      .bind(CLAN_TAG)
      .run();
    expect(await tick("2026-12-10T12:15:00.000Z")).not.toContain("river-race-sync");
    expect(await tick("2026-12-10T13:00:00.000Z")).toContain("river-race-sync");
  });
});
