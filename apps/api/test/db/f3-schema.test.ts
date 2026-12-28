import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import migration from "../../migrations/0003_today_screen.sql?raw";
import { ENDPOINTS } from "../../src/db/schema";

// The F3 tables and the changed CHECKs (specs/003-today-screen/data-model.md), created by
// migrations/0003_today_screen.sql.
const T = "2026-12-10T12:00:00.000Z";

async function columns(table: string): Promise<string[]> {
  const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  return results.map((r) => r.name);
}

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

const RANKING =
  "INSERT INTO clan_ranking (clan_tag, fetched_at, rank, clans_listed) VALUES ('#PQL00002', ?, ?, ?)";
const HEADLINE = "INSERT INTO headline (id, title, published_on, link) VALUES (?, ?, ?, ?)";
const LINK = "https://supercell.com/post";

beforeEach(async () => {
  for (const table of ["clan_ranking", "card", "headline"]) await run(`DELETE FROM ${table}`);
});

describe("F3 schema", () => {
  it("has exactly the columns data-model.md lists (FR-020)", async () => {
    expect(await columns("clan_ranking")).toEqual([
      "clan_tag",
      "fetched_at",
      "rank",
      "clans_listed",
    ]);
    // F4 and F4b add to it (f4b-schema.test.ts).
    expect((await columns("card")).slice(0, 2)).toEqual(["id", "name"]);
    expect(await columns("headline")).toEqual(["id", "title", "published_on", "link"]);
  });

  it("keeps one ranking record per clan and fetch, with no rank when not listed", async () => {
    await run(RANKING, T, null, 999);
    await expect(run(RANKING, T, 5, 999)).rejects.toThrow(/UNIQUE/);
    await expect(run(RANKING, `${T}2`, 0, 999)).rejects.toThrow(/CHECK/);
    await expect(run(RANKING, `${T}3`, 1, 0)).rejects.toThrow(/CHECK/);
  });

  it("refuses a card without a name", async () => {
    await expect(run("INSERT INTO card (id, name) VALUES (1, '')")).rejects.toThrow(/CHECK/);
  });

  it("can hold only one headline, of 1 to 200 characters", async () => {
    await run(HEADLINE, 1, "Test headline", "2026-12-09", LINK);
    await expect(run(HEADLINE, 1, "Another", "2026-12-09", LINK)).rejects.toThrow(/UNIQUE/);
    await expect(run(HEADLINE, 2, "Another", "2026-12-09", LINK)).rejects.toThrow(/CHECK/);
    await run("DELETE FROM headline");
    await expect(run(HEADLINE, 1, "", "2026-12-09", LINK)).rejects.toThrow(/CHECK/);
    await expect(run(HEADLINE, 1, "x".repeat(201), "2026-12-09", LINK)).rejects.toThrow(/CHECK/);
  });

  it("accepts every raw endpoint, the two new ones included, and no other", async () => {
    const insert = `INSERT INTO raw_response (endpoint, tag, fetched_at, sha256, body, parser_version)
       VALUES (?, '-', ?, 'x', x'00', 1)`;
    const quarantine = `INSERT INTO quarantined_response
       (endpoint, tag, fetched_at, size_bytes, sha256, issues, body, status)
       VALUES (?, '-', ?, 1, 'f3-schema', '[]', x'00', 'pending')`;
    expect(ENDPOINTS).toEqual(expect.arrayContaining(["clanrankings", "cards"]));
    for (const endpoint of ENDPOINTS) {
      await run(insert, endpoint, T);
      await run(quarantine, endpoint, T);
    }
    await expect(run(insert, "news", T)).rejects.toThrow(/CHECK/);
    await expect(run(quarantine, "news", T)).rejects.toThrow(/CHECK/);
  });

  it("copies every row of the tables it rebuilds, and recreates their indexes", async () => {
    for (const table of ["raw_response", "quarantined_response"]) {
      const listed = (await columns(table)).map((c) => `"${c}"`).join(", ");
      expect(migration).toContain(
        `INSERT INTO \`__new_${table}\`(${listed}) SELECT ${listed} FROM \`${table}\`;`,
      );
    }
    const { results } = await env.DB.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL
         AND tbl_name IN ('raw_response', 'quarantined_response') ORDER BY name`,
    ).all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      "quarantined_response_endpoint_sha_unique",
      "quarantined_response_fetched_idx",
      "raw_response_endpoint_tag_fetched_idx",
    ]);
    // D1 runs a migration in a transaction, where foreign_keys can't be switched off.
    expect(migration).not.toMatch(/PRAGMA foreign_keys/);
  });
});
