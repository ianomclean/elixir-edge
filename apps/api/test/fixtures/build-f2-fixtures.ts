// Builds the synthetic F2 fixtures (specs/002-clan-river-race-sync tasks.md T002) from the recorded
// clan.json, currentriverrace.json and battlelog.json. Run from the repo root after changing it:
//   node apps/api/test/fixtures/build-f2-fixtures.ts
// Every tag is in the synthetic #PQL range and every name is "Test Player NNN" or "Test Clan NN";
// fixtures.test.ts enforces that. iconUrls are removed to keep the files small.
import { readFileSync, writeFileSync } from "node:fs";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = Record<string, Json>;

const dir = new URL("./", import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8")) as Json;
const TAG_ALPHABET = "0289PYLQGRJCUV";

/** A synthetic tag: #PQL + a prefix letter + two characters of the tag alphabet for n < 196. */
function tag(prefix: string, n: number): string {
  const a = TAG_ALPHABET.charAt(Math.floor(n / TAG_ALPHABET.length));
  const b = TAG_ALPHABET.charAt(n % TAG_ALPHABET.length);
  return `#PQL${prefix}${a}${b}`;
}
const playerName = (n: number) => `Test Player ${String(n).padStart(3, "0")}`;
const clanName = (n: number) => `Test Clan ${String(n).padStart(2, "0")}`;

/** Deep copy without iconUrls. */
function strip(value: Json): Json {
  if (Array.isArray(value)) return value.map(strip);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "iconUrls")
        .map(([key, v]) => [key, strip(v)]),
    );
  }
  return value;
}

const OWNER = { tag: "#PQL00000", name: "Test Player 001" };
const CLAN = { tag: "#PQL00002", name: "Test Clan 01", badgeId: 16000043 };
/** Clanmates in clan.json's member list. */
const MATE_A = { tag: "#PQL00028", name: "Test Player 008" };
const MATE_B = { tag: "#PQL00029", name: "Test Player 009" };

// /clans/{tag}/members: the recorded member list, owner included, in the endpoint's shape.
const clan = read("clan.json") as Obj;
const members = { items: clan.memberList as Json, paging: { cursors: {} } };

// /clans/{tag}/currentriverrace on a training day with five clans (the synced one and four others).
const race = strip(read("currentriverrace.json")) as Obj;
race.periodType = "training";
race.periodIndex = 7;
const others = race.clans as Obj[];
const first = others[0];
if (!first) throw new Error("currentriverrace.json has no other clans");
const fifth = structuredClone(first);
fifth.tag = tag("J", 0);
fifth.name = clanName(20);
fifth.participants = (fifth.participants as Obj[]).map((p, i) => ({
  ...p,
  tag: tag("J", 10 + i),
  name: playerName(300 + i),
}));
race.clans = [...others, fifth];
const own = race.clan as Obj;
(own.participants as Obj[]).forEach((p, i) => {
  p.decksUsedToday = i + 1;
  p.decksUsed = i + 1;
  p.fame = 100 * (i + 1);
});
(race.clans as Obj[]).forEach((c, i) => {
  (c.participants as Obj[]).forEach((p) => {
    p.decksUsedToday = 2;
    p.decksUsed = 2;
  });
  c.finishTime = i === 0 ? "20261209T103000.000Z" : "19691231T235959.000Z";
});
own.finishTime = "19691231T235959.000Z";

// /clans/{tag}/riverracelog: two finished races, five standings each, participants included.
function standing(rank: number, clanRef: { tag: string; name: string }, fame: number): Obj {
  return {
    rank,
    trophyChange: 20 - rank * 10,
    clan: {
      ...clanRef,
      badgeId: 16000000 + rank,
      fame,
      repairPoints: 0,
      finishTime: "20261207T093000.000Z",
      participants: [1, 2].map((i) => ({
        tag: tag("U", rank * 10 + i),
        name: playerName(400 + rank * 10 + i),
        fame: 1000 * i,
        repairPoints: 0,
        boatAttacks: 0,
        decksUsed: 12,
        decksUsedToday: 0,
      })),
      periodPoints: 0,
      clanScore: 4000 + rank,
    },
  };
}
function finishedRace(seasonId: number, sectionIndex: number, createdDate: string): Obj {
  const clans = [CLAN, ...[0, 1, 2, 3].map((i) => ({ tag: tag("U", i), name: clanName(30 + i) }))];
  return {
    seasonId,
    sectionIndex,
    createdDate,
    standings: clans.map((c, i) => standing(i + 1, c, 10000 - i * 500)),
  };
}
const raceLog = {
  items: [finishedRace(130, 1, "20261207T094512.000Z"), finishedRace(130, 0, "20261130T094410.000Z")],
  paging: { cursors: {} },
};

// A clanmate's battle log (MATE_A's): battles against never-members, one against MATE_B, one
// against the owner. And MATE_B's log, holding the clanmate battle seen from the other side.
const base = read("battlelog.json") as Obj[];
function template(i: number): Obj {
  const t = base[i % base.length];
  if (!t) throw new Error("battlelog.json is empty");
  return strip(t) as Obj;
}
const battleTime = (minutesBefore: number) =>
  new Date(Date.UTC(2026, 11, 10, 11, 0, 0) - minutesBefore * 60_000)
    .toISOString()
    .replace(/[-:]/g, "");

function battleOf(
  n: number,
  me: { tag: string; name: string },
  them: { tag: string; name: string; clan?: Obj },
): Obj {
  const battle = template(n);
  battle.battleTime = battleTime(n * 11);
  const team = (battle.team as Obj[])[0];
  const opponent = (battle.opponent as Obj[])[0];
  if (!team || !opponent) throw new Error("template has no players");
  Object.assign(team, me, { clan: CLAN });
  Object.assign(opponent, them);
  if (!them.clan) delete opponent.clan;
  return battle;
}
const stranger = (n: number) => ({
  tag: tag("R", n),
  name: playerName(500 + n),
  clan: { tag: tag("R", 100 + n), name: clanName(50 + n), badgeId: 16000000 },
});
const mates = battleOf(1, MATE_A, { ...MATE_B, clan: CLAN });
mates.type = "clanMate";
const withOwner = battleOf(2, MATE_A, { ...OWNER, clan: CLAN });
const memberLog = [
  battleOf(0, MATE_A, stranger(0)),
  mates,
  withOwner,
  battleOf(3, MATE_A, stranger(3)),
  battleOf(4, MATE_A, stranger(4)),
];
/** The same battle seen from the other side's log. */
const swapped = (battle: Obj): Obj => ({
  ...battle,
  team: battle.opponent ?? [],
  opponent: battle.team ?? [],
});
const memberLogB = [
  swapped(mates),
  battleOf(5, MATE_B, stranger(5)),
];
// The owner's own log holding the battle against MATE_A, as F1 would fetch it.
const ownerLog = [swapped(withOwner)];

const out: [string, Json, "battles" | "pretty"][] = [
  ["members.json", members, "pretty"],
  ["currentriverrace-training.json", race, "pretty"],
  ["riverracelog.json", raceLog, "pretty"],
  ["battlelog-member.json", memberLog, "battles"],
  ["battlelog-member-b.json", memberLogB, "battles"],
  ["battlelog-owner-vs-member.json", ownerLog, "battles"],
];
for (const [name, data, style] of out) {
  const text =
    style === "pretty"
      ? `${JSON.stringify(data, null, 2)}\n`
      : `[\n${(data as Json[]).map((b) => JSON.stringify(b)).join(",\n")}\n]\n`;
  writeFileSync(new URL(name, dir), text);
}
console.log(`Wrote ${out.map(([name]) => name).join(", ")}`);
