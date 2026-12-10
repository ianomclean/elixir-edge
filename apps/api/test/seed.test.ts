import { describe, expect, it } from "vitest";
import { checkSeed } from "../scripts/seed-guard";
import seed from "../seed/preview.sql?raw";
import battlelog from "./fixtures/battlelog.json?raw";
import clan from "./fixtures/clan.json?raw";
import player from "./fixtures/player.json?raw";

const fixtures = [player, clan, battlelog];
const production = ["#2YG92PQC2", "#9VRJ028J"];

describe("the preview seed (apps/api/seed/preview.sql)", () => {
  it("passes the guard", () => {
    expect(checkSeed(seed, fixtures, production)).toEqual([]);
  });

  it("puts a row in every table the health check reads", () => {
    expect(seed).toMatch(/INSERT OR REPLACE INTO `?health`?/i);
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
