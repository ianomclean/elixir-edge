import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { checkSeed, splitStatements } from "../scripts/seed-guard";
import seed from "../seed/preview.sql?raw";
import battlelog from "./fixtures/battlelog.json?raw";
import clan from "./fixtures/clan.json?raw";
import currentRiverRace from "./fixtures/currentriverrace.json?raw";
import player from "./fixtures/player.json?raw";

const fixtures = [player, clan, battlelog, currentRiverRace];
const production = ["#2YG92PQC2", "#9VRJ028J"];

describe("the preview seed (apps/api/seed/preview.sql)", () => {
  it("passes the guard", () => {
    expect(checkSeed(seed, fixtures, production)).toEqual([]);
  });

  it("puts a row in every table the health check reads", () => {
    expect(seed).toMatch(/INSERT OR REPLACE INTO `?health`?/i);
  });

  it("has synthetic battles and a profile snapshot, but no raw or quarantined responses", () => {
    for (const table of ["battle", "battle_player", "profile_snapshot"]) {
      expect(seed).toMatch(new RegExp(`INSERT OR IGNORE INTO \`${table}\``));
    }
    expect(seed).not.toMatch(/raw_response|quarantined_response/);
  });

  it("has synthetic clan, member and race rows (F2)", () => {
    for (const table of [
      "clan_snapshot",
      "clan_member",
      "member_snapshot",
      "race_snapshot",
      "race_clan",
      "race_participant",
      "finished_race",
      "finished_race_clan",
    ]) {
      expect(seed).toMatch(new RegExp(`INSERT OR IGNORE INTO \`${table}\``));
    }
  });

  it("has a synthetic ranking, cards, a headline and the runs behind them (F3)", () => {
    for (const table of ["clan_ranking", "card", "headline", "sync_run"]) {
      expect(seed).toMatch(new RegExp(`INSERT OR IGNORE INTO \`${table}\``));
    }
  });

  it("has a synthetic top-deck sample (F4)", () => {
    for (const table of ["top_deck_sample", "top_deck_win_condition"]) {
      expect(seed).toMatch(new RegExp(`INSERT OR IGNORE INTO \`${table}\``));
    }
  });

  it("has synthetic top-deck pairs (F4b)", () => {
    expect(seed).toMatch(/INSERT OR IGNORE INTO `top_deck_pair`/);
  });

  it("applies cleanly to the migrated database, twice", async () => {
    for (let run = 0; run < 2; run++) {
      for (const statement of splitStatements(seed)) await env.DB.prepare(statement).run();
    }
    const row = await env.DB.prepare(
      "SELECT count(*) AS n FROM battle_player WHERE battle_id IN (SELECT battle_id FROM battle)",
    ).first<{ n: number }>();
    expect(row?.n).toBe(2);
  });
});

describe("checkSeed", () => {
  const ok = "-- synthetic\nINSERT OR REPLACE INTO players (tag) VALUES ('#PQL00000');\n";

  it("accepts data statements whose tags all come from the fixtures", () => {
    expect(checkSeed(ok, fixtures, production)).toEqual([]);
  });

  it("rejects a tag that isn't in the fixtures (it may be a real player)", () => {
    const sql = "INSERT INTO players (tag) VALUES ('#Q8RJ2PL9');";
    expect(checkSeed(sql, fixtures, production).join("\n")).toMatch(
      /#Q8RJ2PL9.*not in the fixtures/,
    );
  });

  it("rejects the production player and clan tags, however they are written", () => {
    const sql = "INSERT INTO t VALUES ('#2yg92pqc2'), ('%239VRJ028J');";
    const problems = checkSeed(sql, fixtures, production).join("\n");
    expect(problems).toMatch(/#2YG92PQC2/);
    expect(problems).toMatch(/#9VRJ028J/);
  });

  it("rejects schema changes and anything else that isn't plain data", () => {
    for (const sql of [
      "DROP TABLE health;",
      "CREATE TABLE x (id integer);",
      "ALTER TABLE health ADD COLUMN y text;",
      "UPDATE health SET id = 2;",
      "ATTACH DATABASE 'x' AS y;",
      "PRAGMA foreign_keys = OFF;",
    ]) {
      expect(checkSeed(sql, fixtures, production).join("\n"), sql).toMatch(/only INSERT/);
    }
  });

  it("allows INSERT OR IGNORE and DELETE FROM", () => {
    const sql =
      "DELETE FROM health;\nINSERT OR IGNORE INTO health (id, checked_at) VALUES (1, 'x');";
    expect(checkSeed(sql, fixtures, production)).toEqual([]);
  });

  it("does not split statements on semicolons inside strings", () => {
    const sql = "INSERT INTO notes (text) VALUES ('a; DROP TABLE health');";
    expect(checkSeed(sql, fixtures, production)).toEqual([]);
  });

  it("rejects an empty seed", () => {
    expect(checkSeed("-- nothing\n", fixtures, production).join("\n")).toMatch(/no statements/);
  });
});
