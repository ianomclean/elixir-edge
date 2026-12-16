// Builds the synthetic battle-sync fixtures from battlelog.json (tasks.md T002). Run from the repo
// root after changing it: node apps/api/test/fixtures/build-sync-fixtures.ts
// Every tag is in the synthetic #PQL range and every name is "Test Player NNN" or "Test Clan NN";
// fixtures.test.ts enforces that. iconUrls are removed to keep the files small.
import { readFileSync, writeFileSync } from "node:fs";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Obj = Record<string, Json>;

const dir = new URL("./", import.meta.url);
const base = JSON.parse(readFileSync(new URL("battlelog.json", dir), "utf8")) as Obj[];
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

/** API battle time for minute offset m before 2026-12-10 12:00:00 UTC. */
function battleTime(minutesBefore: number): string {
  const d = new Date(Date.UTC(2026, 11, 10, 12, 0, 0) - minutesBefore * 60_000);
  return d.toISOString().replace(/[-:]/g, "");
}

function template(i: number): Obj {
  const t = base[i % base.length];
  if (!t) throw new Error("battlelog.json is empty");
  return strip(t) as Obj;
}

const players = (battle: Obj, side: "team" | "opponent") => battle[side] as Obj[];

/** Battle n of the overlap series: the owner from battlelog.json against a fresh opponent. */
function overlapBattle(n: number): Obj {
  const battle = template(n);
  battle.battleTime = battleTime(n * 7);
  const opponent = players(battle, "opponent")[0];
  if (!opponent) throw new Error("template has no opponent");
  opponent.tag = tag("Q", n);
  opponent.name = playerName(100 + n);
  opponent.clan = { tag: tag("C", n), name: clanName(10 + (n % 80)), badgeId: 16000000 };
  return battle;
}

// 30 battles, newest first as the API returns them: A is the oldest 25, B the newest 25.
const series = Array.from({ length: 30 }, (_, n) => overlapBattle(n));
const overlapA = series.slice(5);
const overlapB = series.slice(0, 25);

// One 2v2 battle: the owner and a teammate against two opponents.
function twoVTwo(): Obj {
  const battle = template(0);
  battle.type = "PvP";
  battle.battleTime = battleTime(400);
  battle.gameMode = { id: 72000009, name: "TeamVsTeam" };
  delete battle.leagueNumber;
  const owner = players(battle, "team")[0];
  const firstOpponent = players(battle, "opponent")[0];
  if (!owner || !firstOpponent) throw new Error("template has no players");
  delete owner.trophyChange;
  delete firstOpponent.trophyChange;
  const teammate: Obj = {
    ...(strip(owner) as Obj),
    tag: tag("Y", 1),
    name: playerName(201),
    crowns: owner.crowns ?? 0,
  };
  const opponent = (n: number): Obj => ({
    ...(strip(firstOpponent) as Obj),
    tag: tag("Y", 10 + n),
    name: playerName(210 + n),
    clan: { tag: tag("G", n), name: clanName(90 + n), badgeId: 16000000 },
  });
  battle.team = [owner, teammate];
  battle.opponent = [opponent(0), opponent(1)];
  return battle;
}
const twoV2 = twoVTwo();
const twoV2OpponentView = { ...twoV2, team: twoV2.opponent, opponent: twoV2.team } as Obj;

// A log that fails validation, as after an upstream change: its last battle has battleTime renamed
// to battleTimeUtc. Its battles are in no other fixture, so replay tests can tell them apart.
const invalid = Array.from({ length: 3 }, (_, i) => overlapBattle(40 + i));
const renamed = invalid[2];
if (renamed) {
  renamed.battleTimeUtc = renamed.battleTime ?? null;
  delete renamed.battleTime;
}

const out: [string, Json][] = [
  ["battlelog-overlap-a.json", overlapA],
  ["battlelog-overlap-b.json", overlapB],
  ["battlelog-2v2.json", [twoV2]],
  ["battlelog-2v2-opponent-view.json", [twoV2OpponentView]],
  ["battlelog-invalid.json", invalid],
];
// One battle per line keeps diffs readable without pretty-printing ~10k lines per file.
for (const [name, data] of out) {
  const battles = (data as Json[]).map((battle) => JSON.stringify(battle));
  writeFileSync(new URL(name, dir), `[\n${battles.join(",\n")}\n]\n`);
}
console.log(`Wrote ${out.map(([name]) => name).join(", ")}`);
