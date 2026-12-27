import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { runRetention } from "../../src/ingest/retention";
import { clearSyncTables, OWNER } from "../support/sync";

const NOW = new Date("2026-12-16T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

/** A run under its own name in `kind`, scheduled and (unless `started` is false) started then. */
async function run(kind: string, outcome: string, days: number, started = true) {
  await env.DB.prepare(
    `INSERT INTO sync_run (kind, scheduled_time, started_at, outcome, include_profile)
     VALUES (?, ?, ?, ?, 0)`,
  )
    .bind(kind, daysAgo(days), started ? daysAgo(days) : null, outcome)
    .run();
}
const kept = async () => {
  const { results } = await env.DB.prepare("SELECT kind FROM sync_run ORDER BY id").all<{
    kind: string;
  }>();
  return results.map((r) => r.kind);
};

beforeEach(async () => {
  await clearSyncTables();
});

describe("retention of sync runs", () => {
  it("keeps failed runs for 180 days and the rest for 90", async () => {
    await run("failed-181", "failed", 181);
    await run("failed-179", "failed", 179);
    await run("failed-91", "failed", 91);
    await run("success-91", "success", 91);
    await run("success-89", "success", 89);
    await run("running-91", "running", 91);
    await run("running-89", "running", 89);
    const { runs } = await runRetention(env.DB, NOW, { ownerTag: OWNER });
    expect(await kept()).toEqual(["failed-179", "failed-91", "success-89", "running-89"]);
    expect(runs).toBe(3);
  });

  it("goes by the scheduled time of a run that never started", async () => {
    await run("failed-181", "failed", 181, false);
    await run("failed-100", "failed", 100, false);
    await run("success-100", "success", 100, false);
    const { runs } = await runRetention(env.DB, NOW, { ownerTag: OWNER });
    expect(await kept()).toEqual(["failed-100"]);
    expect(runs).toBe(2);
  });
});
