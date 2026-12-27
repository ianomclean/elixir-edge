// The card-role list (specs/004-deck-doctor FR-014, research.md R5): what each card does in a deck.
// The owner approves every change by PR. It covers every card in production's card table on 27
// December 2026; IDs and names come from there. A card that is not here shows as "not classified"
// (FR-015), no gap is reported in a deck holding it, and the owner is warned daily until it is added.
//
// The rules the list was drafted by:
// - winCondition: goes for towers: cards that attack only buildings (except Ice Golem, Rune Giant
//   and Suspicious Bush, which decks aren't built around), and Goblin Barrel, Graveyard,
//   Miner, X-Bow, Mortar, Goblin Drill and Three Musketeers.
// - hitsAir: it, or what it carries or keeps spawning, attacks flying troops. Spells are left out:
//   they have their own two checks.
// - flies: only cards that hit air can stop it.
// - smallSpell: a spell of up to 3 elixir whose damage kills Skeletons and Bats (81 hitpoints
//   at level 11). A spell that hits only the ground is judged by its damage alone.
// - bigSpell: a spell of 4 or more elixir whose damage kills a Musketeer or Wizard, or finishes a
//   low tower.
// - Rage and Freeze have no spell role, by name: their damage is incidental.
//   The figures are in research.md R5. Check them when a balance change alters a spell's cost or
//   damage, or a troop's hitpoints.
// - building: stays where it is placed.
// - tankKiller: high damage to one target, or a cheap swarm that surrounds it.
// - swarm: it deploys 3 or more units at once, or keeps spawning units. Units made once, when it dies
//   or by an ability, don't count (specs/006-deck-doctor-v2 FR-015).

export type CardRole =
  | "winCondition"
  | "hitsAir"
  | "flies"
  | "smallSpell"
  | "bigSpell"
  | "building"
  | "tankKiller"
  | "swarm";

export interface ListedCard {
  name: string;
  /** Empty: on the list, with none of these roles. */
  roles: readonly CardRole[];
}

const card = (name: string, ...roles: CardRole[]): ListedCard => ({ name, roles });

export const CARD_ROLES: ReadonlyMap<number, ListedCard> = new Map([
  [26000000, card("Knight")],
  [26000001, card("Archers", "hitsAir")],
  [26000002, card("Goblins", "swarm")],
  [26000003, card("Giant", "winCondition")],
  [26000004, card("P.E.K.K.A", "tankKiller")],
  [26000005, card("Minions", "hitsAir", "flies", "swarm")],
  [26000006, card("Balloon", "winCondition", "flies")],
  [26000007, card("Witch", "hitsAir", "swarm")],
  [26000008, card("Barbarians", "tankKiller", "swarm")],
  [26000009, card("Golem", "winCondition")],
  [26000010, card("Skeletons", "swarm")],
  [26000011, card("Valkyrie")],
  [26000012, card("Skeleton Army", "tankKiller", "swarm")],
  [26000013, card("Bomber")],
  [26000014, card("Musketeer", "hitsAir")],
  [26000015, card("Baby Dragon", "hitsAir", "flies")],
  [26000016, card("Prince", "tankKiller")],
  [26000017, card("Wizard", "hitsAir")],
  [26000018, card("Mini P.E.K.K.A", "tankKiller")],
  [26000019, card("Spear Goblins", "hitsAir", "swarm")],
  [26000020, card("Giant Skeleton")],
  [26000021, card("Hog Rider", "winCondition")],
  [26000022, card("Minion Horde", "hitsAir", "flies", "tankKiller", "swarm")],
  [26000023, card("Ice Wizard", "hitsAir")],
  [26000024, card("Royal Giant", "winCondition")],
  [26000025, card("Guards", "swarm")],
  [26000026, card("Princess", "hitsAir")],
  [26000027, card("Dark Prince")],
  [26000028, card("Three Musketeers", "winCondition", "hitsAir", "swarm")],
  [26000029, card("Lava Hound", "winCondition", "flies")],
  [26000030, card("Ice Spirit", "hitsAir")],
  [26000031, card("Fire Spirit", "hitsAir")],
  [26000032, card("Miner", "winCondition")],
  [26000033, card("Sparky", "tankKiller")],
  [26000034, card("Bowler")],
  [26000035, card("Lumberjack", "tankKiller")],
  [26000036, card("Battle Ram", "winCondition")],
  [26000037, card("Inferno Dragon", "hitsAir", "flies", "tankKiller")],
  [26000038, card("Ice Golem")],
  [26000039, card("Mega Minion", "hitsAir", "flies")],
  [26000040, card("Dart Goblin", "hitsAir")],
  [26000041, card("Goblin Gang", "hitsAir", "swarm")],
  [26000042, card("Electro Wizard", "hitsAir")],
  [26000043, card("Elite Barbarians", "tankKiller")],
  [26000044, card("Hunter", "hitsAir", "tankKiller")],
  [26000045, card("Executioner", "hitsAir")],
  [26000046, card("Bandit")],
  [26000047, card("Royal Recruits", "swarm")],
  [26000048, card("Night Witch", "hitsAir", "swarm")],
  [26000049, card("Bats", "hitsAir", "flies", "swarm")],
  [26000050, card("Royal Ghost")],
  [26000051, card("Ram Rider", "winCondition", "hitsAir")],
  [26000052, card("Zappies", "hitsAir", "swarm")],
  [26000053, card("Rascals", "hitsAir", "swarm")],
  [26000054, card("Cannon Cart")],
  [26000055, card("Mega Knight")],
  [26000056, card("Skeleton Barrel", "winCondition", "flies")],
  [26000057, card("Flying Machine", "hitsAir", "flies")],
  [26000058, card("Wall Breakers", "winCondition")],
  [26000059, card("Royal Hogs", "winCondition", "swarm")],
  [26000060, card("Goblin Giant", "winCondition", "hitsAir")],
  [26000061, card("Fisherman")],
  [26000062, card("Magic Archer", "hitsAir")],
  [26000063, card("Electro Dragon", "hitsAir", "flies")],
  [26000064, card("Firecracker", "hitsAir")],
  [26000065, card("Mighty Miner", "tankKiller")],
  [26000067, card("Elixir Golem", "winCondition")],
  [26000068, card("Battle Healer")],
  [26000069, card("Skeleton King")],
  [26000072, card("Archer Queen", "hitsAir")],
  [26000074, card("Golden Knight")],
  [26000077, card("Monk")],
  [26000080, card("Skeleton Dragons", "hitsAir", "flies")],
  [26000083, card("Mother Witch", "hitsAir")],
  [26000084, card("Electro Spirit", "hitsAir")],
  [26000085, card("Electro Giant", "winCondition")],
  [26000087, card("Phoenix", "hitsAir", "flies")],
  [26000093, card("Little Prince", "hitsAir")],
  [26000095, card("Goblin Demolisher")],
  // Its arms hit ground only; its rocket hits air too.
  [26000096, card("Goblin Machine", "hitsAir")],
  [26000097, card("Suspicious Bush")],
  // The Monster attacks only buildings; the Doctor hits air.
  [26000099, card("Goblinstein", "winCondition", "hitsAir")],
  [26000101, card("Rune Giant")],
  [26000102, card("Berserker")],
  [26000103, card("Boss Bandit")],
  [26000106, card("Ronin", "tankKiller")],
  [26000107, card("Minion Giant", "winCondition", "flies")],
  [26000108, card("Barbarian King", "tankKiller")],
  [27000000, card("Cannon", "building")],
  [27000001, card("Goblin Hut", "hitsAir", "building", "swarm")],
  [27000002, card("Mortar", "winCondition", "building")],
  [27000003, card("Inferno Tower", "hitsAir", "building", "tankKiller")],
  [27000004, card("Bomb Tower", "building")],
  [27000005, card("Barbarian Hut", "building", "swarm")],
  [27000006, card("Tesla", "hitsAir", "building")],
  [27000007, card("Elixir Collector", "building")],
  [27000008, card("X-Bow", "winCondition", "building")],
  [27000009, card("Tombstone", "building", "swarm")],
  [27000010, card("Furnace", "hitsAir", "swarm")],
  [27000012, card("Goblin Cage", "building")],
  [27000013, card("Goblin Drill", "winCondition", "building", "swarm")],
  [28000000, card("Fireball", "bigSpell")],
  [28000001, card("Arrows", "smallSpell")],
  [28000002, card("Rage")],
  [28000003, card("Rocket", "bigSpell")],
  [28000004, card("Goblin Barrel", "winCondition", "swarm")],
  [28000005, card("Freeze")],
  [28000006, card("Mirror")],
  [28000007, card("Lightning", "bigSpell")],
  [28000008, card("Zap", "smallSpell")],
  [28000009, card("Poison", "bigSpell")],
  [28000010, card("Graveyard", "winCondition", "swarm")],
  [28000011, card("The Log", "smallSpell")],
  [28000012, card("Tornado", "smallSpell")],
  [28000013, card("Clone")],
  [28000014, card("Earthquake", "smallSpell")],
  [28000015, card("Barbarian Barrel", "smallSpell")],
  [28000016, card("Heal Spirit")],
  [28000017, card("Giant Snowball", "smallSpell")],
  [28000018, card("Royal Delivery", "smallSpell")],
  [28000023, card("Void", "bigSpell")],
  [28000024, card("Goblin Curse", "smallSpell")],
  // A troop, though its ID is a spell's. It flies and hits air when played for 6 elixir, not for 3.
  [28000025, card("Spirit Empress", "hitsAir", "flies")],
  [28000026, card("Vines", "smallSpell")],
]);

export const isClassified = (id: number): boolean => CARD_ROLES.has(id);

/** The cards that are not on the list, by ID (FR-015). */
export const notClassified = <T extends { id: number }>(cards: readonly T[]): T[] =>
  cards.filter(({ id }) => !isClassified(id)).toSorted((a, b) => a.id - b.id);

export const hasRole = (id: number, role: CardRole): boolean =>
  CARD_ROLES.get(id)?.roles.includes(role) ?? false;

export const WIN_CONDITIONS: readonly number[] = [...CARD_ROLES.keys()].filter((id) =>
  hasRole(id, "winCondition"),
);
