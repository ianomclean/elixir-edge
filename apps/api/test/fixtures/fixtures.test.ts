import { describe, expect, it } from "vitest";

// Every recorded fixture must be synthetic (FR-015, constitution VIII): player and clan tags in the
// #PQL range, player names "Test Player NNN" and clan names "Test Clan NN".
const files = import.meta.glob("./*.json", { query: "?raw", import: "default", eager: true });

const SYNC_FIXTURES = [
  "battlelog-overlap-a.json",
  "battlelog-overlap-b.json",
  "battlelog-2v2.json",
  "battlelog-2v2-opponent-view.json",
  "battlelog-invalid.json",
];

// F2 (specs/002-clan-river-race-sync tasks.md T002), built by build-f2-fixtures.ts.
const F2_FIXTURES = [
  "members.json",
  "currentriverrace-training.json",
  "riverracelog.json",
  "battlelog-member.json",
  "battlelog-member-b.json",
  "battlelog-owner-vs-member.json",
];

// F3 (specs/003-today-screen tasks.md T002), built by build-f3-fixtures.ts.
const F3_FIXTURES = ["clanrankings.json"];

// F4 (specs/004-deck-doctor tasks.md T002), built by build-f4-fixtures.ts.
const F4_FIXTURES = [
  "pathoflegend-uk.json",
  "pathoflegend-global.json",
  "battlelog-top-player.json",
];

const TAG_LIKE = /(?:#|%23)[0-9A-Z]{3,}/gi;
const SYNTHETIC_TAG = /^(?:#|%23)PQL[0289PYLQGRJCUV]+$/;
const SYNTHETIC_NAME = /^Test (?:Player \d{3}|Clan \d{2})$/;

/** Problems in one fixture: non-synthetic tags anywhere, non-synthetic names of tagged objects. */
function fixtureProblems(text: string): string[] {
  const problems: string[] = [];
  for (const match of text.matchAll(TAG_LIKE)) {
    if (!SYNTHETIC_TAG.test(match[0].toUpperCase())) problems.push(`tag ${match[0]}`);
  }
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(walk);
    } else if (value !== null && typeof value === "object") {
      const record = value as Record<string, unknown>;
      if ("tag" in record && "name" in record && !SYNTHETIC_NAME.test(String(record.name))) {
        problems.push(`name ${JSON.stringify(record.name)}`);
      }
      Object.values(record).forEach(walk);
    }
  };
  walk(JSON.parse(text));
  return problems;
}

describe("recorded fixtures (apps/api/test/fixtures)", () => {
  it("include the battle-sync fixtures", () => {
    const names = Object.keys(files).map((path) => path.replace("./", ""));
    expect(names).toEqual(expect.arrayContaining(SYNC_FIXTURES));
  });

  it("include the F2 fixtures", () => {
    const names = Object.keys(files).map((path) => path.replace("./", ""));
    expect(names).toEqual(expect.arrayContaining(F2_FIXTURES));
  });

  it("include the F3 fixtures", () => {
    const names = Object.keys(files).map((path) => path.replace("./", ""));
    expect(names).toEqual(expect.arrayContaining(F3_FIXTURES));
  });

  it("include the F4 fixtures", () => {
    const names = Object.keys(files).map((path) => path.replace("./", ""));
    expect(names).toEqual(expect.arrayContaining(F4_FIXTURES));
  });

  it.each(Object.entries(files))("%s holds only synthetic tags and names", (_path, text) => {
    expect(fixtureProblems(text)).toEqual([]);
  });
});

describe("fixtureProblems", () => {
  it("flags a tag outside the #PQL range, raw or URL-encoded", () => {
    expect(fixtureProblems('[{"tag":"#2YG92PQC2","name":"Test Player 001"}]')).toEqual([
      "tag #2YG92PQC2",
    ]);
    expect(fixtureProblems('{"url":"/players/%239VRJ028J"}')).toEqual(["tag %239VRJ028J"]);
  });

  it("flags a player or clan name that isn't synthetic", () => {
    expect(fixtureProblems('{"tag":"#PQL00000","name":"Real Person"}')).toEqual([
      'name "Real Person"',
    ]);
  });

  it("accepts synthetic tags and names, and ignores names of untagged objects (cards)", () => {
    const ok = '{"tag":"#PQL00000","name":"Test Player 001","cards":[{"name":"Knight"}]}';
    expect(fixtureProblems(ok)).toEqual([]);
  });
});

describe("the 2v2 fixtures", () => {
  it("hold one battle seen from both sides", () => {
    const owner = JSON.parse(files["./battlelog-2v2.json"] ?? "[]") as Battle[];
    const other = JSON.parse(files["./battlelog-2v2-opponent-view.json"] ?? "[]") as Battle[];
    expect(owner).toHaveLength(1);
    expect(other).toHaveLength(1);
    expect(owner[0]?.team).toHaveLength(2);
    expect(owner[0]?.opponent).toHaveLength(2);
    expect(other[0]?.team).toEqual(owner[0]?.opponent);
    expect(other[0]?.opponent).toEqual(owner[0]?.team);
  });
});

describe("the overlap fixtures", () => {
  it("are 25 battles each, overlapping by 20", () => {
    const times = (name: string) =>
      (JSON.parse(files[`./${name}`] ?? "[]") as Battle[]).map((b) => b.battleTime);
    const a = times("battlelog-overlap-a.json");
    const b = times("battlelog-overlap-b.json");
    expect(a).toHaveLength(25);
    expect(b).toHaveLength(25);
    expect(b.filter((t) => a.includes(t))).toHaveLength(20);
  });
});

describe("the F2 fixtures", () => {
  const json = (name: string) => JSON.parse(files[`./${name}`] ?? "null") as unknown;

  it("give a training-day race with five clans", () => {
    const race = json("currentriverrace-training.json") as { periodType: string; clans: unknown[] };
    expect(race.periodType).toBe("training");
    expect(race.clans.length + 1).toBe(5);
  });

  it("give two finished races of five standings", () => {
    const log = json("riverracelog.json") as { items: { standings: unknown[] }[] };
    expect(log.items.map((r) => r.standings.length)).toEqual([5, 5]);
  });

  it("give the clanmate battle from both clanmates' logs and the owner battle from both sides", () => {
    const a = json("battlelog-member.json") as Battle[];
    const b = json("battlelog-member-b.json") as Battle[];
    const owner = json("battlelog-owner-vs-member.json") as Battle[];
    expect(b[0]?.team).toEqual(a[1]?.opponent);
    expect(owner[0]?.team).toEqual(a[2]?.opponent);
    expect(owner[0]?.battleTime).toBe(a[2]?.battleTime);
  });
});

describe("the F3 clan ranking fixture", () => {
  it("lists clans in rank order, with the synced clan 3rd", () => {
    const { items } = JSON.parse(files["./clanrankings.json"] ?? "null") as {
      items: { tag: string; rank: number }[];
    };
    expect(items.map((c) => c.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(items[2]?.tag).toBe("#PQL00002");
  });
});

describe("the F4 ranking fixtures", () => {
  it("share two players, so a sample must read each once", () => {
    const tags = (name: string) =>
      (JSON.parse(files[`./${name}`] ?? "null") as { items: { tag: string }[] }).items.map(
        (p) => p.tag,
      );
    const uk = tags("pathoflegend-uk.json");
    expect(tags("pathoflegend-global.json").filter((t) => uk.includes(t))).toHaveLength(2);
  });
});

interface Battle {
  battleTime?: string;
  team: unknown[];
  opponent: unknown[];
}
