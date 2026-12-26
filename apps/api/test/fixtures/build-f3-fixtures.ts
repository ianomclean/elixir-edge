// Builds the synthetic F3 fixture (specs/003-today-screen tasks.md T002). Run from the repo root
// after changing it:
//   node apps/api/test/fixtures/build-f3-fixtures.ts
// The shape is the API's /locations/{id}/rankings/clans response; every tag and name is made up.
import { writeFileSync } from "node:fs";

const SCORES = [152000, 149500, 138419, 121300, 98750];
/** The synced clan of clan.json is 3rd. */
const TAGS = ["#PQLR00", "#PQLR02", "#PQL00002", "#PQLR08", "#PQLR09"];

const items = SCORES.map((clanScore, i) => ({
  tag: TAGS[i],
  name: i === 2 ? "Test Clan 01" : `Test Clan ${String(60 + i)}`,
  rank: i + 1,
  previousRank: i + 1,
  location: { id: 57000248, name: "United Kingdom", isCountry: true, countryCode: "GB" },
  clanScore,
  members: 50 - i,
  badgeId: 16000043 + i,
}));

const text = `${JSON.stringify({ items, paging: { cursors: {} } }, null, 2)}\n`;
writeFileSync(new URL("./clanrankings.json", import.meta.url), text);
console.log("Wrote clanrankings.json");
