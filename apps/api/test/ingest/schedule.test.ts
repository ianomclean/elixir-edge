import { createScheduledController } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Env, JobMessage } from "../../src/env";
import { isWarDay, planJobs, scheduleJobs, type ScheduleState } from "../../src/jobs";
import { CLAN_TAG, clearF2Tables } from "../support/f2";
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
