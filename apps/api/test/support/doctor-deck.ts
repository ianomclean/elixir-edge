// A listed deck with one gap, for the swap and suggestion tests: it has 1 card that hits air. Pure.
import { storedCard } from "./doctor";

export const [KNIGHT, ARCHERS, GOBLINS, MINIONS, BALLOON] = [
  26000000, 26000001, 26000002, 26000005, 26000006,
];
export const [MUSKETEER, BABY_DRAGON, MINI_PEKKA, HOG, GOLEM] = [
  26000014, 26000015, 26000018, 26000021, 26000009,
];
export const [CANNON, FIREBALL, ARROWS, BARREL, LOG] = [
  27000000, 28000000, 28000001, 28000015, 28000011,
];
export const PRINCE = 26000016;

export const ONE_AIR = [KNIGHT, GOBLINS, MUSKETEER, MINI_PEKKA, HOG, CANNON, FIREBALL, LOG];

/** The deck with cards replaced: `swapped([MUSKETEER, KNIGHT])` takes the Musketeer out. */
export const swapped = (...changes: [out: number, into: number][]) =>
  ONE_AIR.map((id) => changes.find(([out]) => out === id)?.[1] ?? id);

const CARDS: [id: number, name: string, elixirCost: number][] = [
  [KNIGHT, "Knight", 3],
  [ARCHERS, "Archers", 3],
  [GOBLINS, "Goblins", 2],
  [MINIONS, "Minions", 3],
  [BALLOON, "Balloon", 5],
  [MUSKETEER, "Musketeer", 4],
  [BABY_DRAGON, "Baby Dragon", 4],
  [MINI_PEKKA, "Mini P.E.K.K.A", 4],
  [HOG, "Hog Rider", 4],
  [GOLEM, "Golem", 8],
  [PRINCE, "Prince", 5],
  [CANNON, "Cannon", 3],
  [FIREBALL, "Fireball", 4],
  [ARROWS, "Arrows", 3],
  [BARREL, "Barbarian Barrel", 2],
  [LOG, "The Log", 2],
];
export const STORED = new Map(
  CARDS.map(([id, name, elixirCost]) => [id, storedCard(name, elixirCost)]),
);

/** A card the owner has, `below` levels under its maximum. */
export const owned = (id: number, below = 0, maxLevel = 16) => ({
  id,
  level: maxLevel - below,
  maxLevel,
});
