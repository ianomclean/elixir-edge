// Builds the synthetic F4 fixtures (specs/004-deck-doctor tasks.md T002). Run from the repo root
// after changing it:
//   node apps/api/test/fixtures/build-f4-fixtures.ts
// Shapes are the API's /locations/{id}/pathoflegend/players and /players/{tag}/battlelog responses;
// every tag and name is made up. The first two players of the UK list are also in the global one.
import { writeFileSync } from "node:fs";

const RANKED = {
  uk: ["#PQL0008Q", "#PQL0008R", "#PQL0008J"],
  global: ["#PQL0008C", "#PQL0008Q", "#PQL0008U", "#PQL0008R"],
};

const ranking = (tags: string[]) => ({
  items: tags.map((tag, i) => ({
    tag,
    name: `Test Player ${String(300 + i)}`,
    expLevel: 60 + i,
    eloRating: 3400 - i,
    rank: i + 1,
  })),
  paging: { cursors: {} },
});

type Card = [id: number, name: string, elixirCost?: number];
const HOG: Card[] = [
  [26000021, "Hog Rider", 4],
  [26000014, "Musketeer", 4],
  [26000010, "Skeletons", 1],
  [26000030, "Ice Spirit", 1],
  [26000038, "Ice Golem", 2],
  [27000000, "Cannon", 3],
  [28000000, "Fireball", 4],
  [28000011, "The Log", 2],
];
const BALLOON: Card[] = [
  [26000006, "Balloon", 5],
  [26000029, "Lava Hound", 7],
  [26000039, "Mega Minion", 3],
  [26000015, "Baby Dragon", 4],
  [26000025, "Guards", 3],
  [27000009, "Tombstone", 3],
  [28000001, "Arrows", 3],
  [28000006, "Mirror"],
];

const side = (tag: string, name: string, cards: Card[], crowns: number) => ({
  tag,
  name,
  crowns,
  cards: cards.map(([id, card, elixirCost]) => ({
    name: card,
    id,
    level: 14,
    maxLevel: 16,
    rarity: "common",
    ...(elixirCost === undefined ? {} : { elixirCost }),
  })),
});

const battle = (type: string, battleTime: string, cards: Card[]) => ({
  type,
  battleTime,
  gameMode: { id: 72000464, name: "Ranked1v1_NewArena2" },
  team: [side("#PQL0008Q", "Test Player 300", cards, 1)],
  opponent: [side("#PQL0008U", "Test Player 302", BALLOON, 0)],
});

/** Newest first, as the API sends them. The latest Path of Legends deck is the second one. */
const log = [
  battle("PvP", "20261209T120000.000Z", BALLOON),
  battle("pathOfLegend", "20261209T110000.000Z", HOG),
  battle("pathOfLegend", "20261209T100000.000Z", BALLOON),
];

const write = (name: string, body: unknown) => {
  writeFileSync(new URL(`./${name}`, import.meta.url), `${JSON.stringify(body, null, 2)}\n`);
  console.log(`Wrote ${name}`);
};
write("pathoflegend-uk.json", ranking(RANKED.uk));
write("pathoflegend-global.json", ranking(RANKED.global));
write("battlelog-top-player.json", log);
