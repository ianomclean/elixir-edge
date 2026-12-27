# Research: Deck doctor (F4)

Phase 0 of [plan.md](./plan.md).

## R1. Working the figures out on request (SC-005, SC-009, "Notes for the plan")

- **Decision**: One query returns each of the owner's battles as a short JSON record (row number, time, mode, result, both
  decks' card IDs, level gap), joined per month into one string. The Worker parses it and pure functions do the rest.
  Nothing is stored, so FR-025 stands.
- **Measured** in local workerd with 5,000 battles, one opponent each (the second on T006's code; T025's test guards it):

  | Approach                                  | Time    | D1 rows read |
  | ----------------------------------------- | ------- | ------------ |
  | Group and count in SQL with `json_each`   | ~200 ms | 280,000      |
  | Compact records, cards read by fixed path | ~100 ms | 20,000       |

  D1 counts every element `json_each` unpacks as a row read, so counting in SQL would pass 50% of the 5 million a day at
  about 9 loads. Reading the records takes the Worker about 5 ms of
  processor time once warm, and up to about 15 ms on a first run; parsing the stored decks themselves (about 8 MB) would
  take far more. The free plan allows 10 ms. The owner has far fewer battles than 5,000 today.

- **Alternatives**: summary tables (need a change to FR-025, and are not needed).

## R2. Evidence equals the count (FR-023, SC-003)

- **Decision**: Each claim has a name (`card:26000055`, `hour:20`) that maps to one filter over the records. The evidence
  route applies that filter, then reads the decks of one page of battles. Lists come 25 battles a page.

## R3. Deck identity (playbook; FR-002)

- **Decision**: The 8 card IDs in ascending order, joined by `-`, with `e` or `h` after a card in an Evolution or Hero slot.
- **Open check for the owner**: F1 inferred that `evolutionLevel` 1 means the Evolution slot and 2 the Hero slot. That was
  never confirmed, and production can't be read from an agent session: quickstart §3 has the query to check it.

## R4. Levels on one scale (FR-011)

- **Decision**: A card's level is measured as levels below its own maximum (`maxLevel - level`). A battle's gap is the
  opponent's total minus the owner's, in eighths of a level: whole numbers, so nothing is rounded before 0.5 (4 eighths)
  is compared.
- **Rationale**: In the fixtures maximums are 16 common, 14 rare, 11 epic, 8 legendary, 6 champion, and the game shows all
  of them as the same top level. Both decks come from one battle, so a later rise of the cap doesn't matter.
- Evidence shows "level 14 of 16", as the API gives it.

## R5. Card roles (FR-014, FR-015)

- **Decision**: `card-roles.ts` maps card IDs to roles. IDs and names are production's card table on 27 December 2026 (124
  cards), kept as the fixture `production-cards.json`; a test fails if one is missing from the list. What a card targets
  comes from RoyaleAPI's public `cr-api-data` (October 2023) and, for later cards, Supercell's release posts, with
  RoyaleAPI and the wikis where a post doesn't say.
- **New cards**: nothing about them is stored (FR-025), so the daily card list can't tell a card's first day from its
  second. It warns every day until the card is on the list; a fingerprint keeps each card in one Sentry issue.
- **Drafting rules**, for the owner to approve:
  - _Hits air_: troops and buildings that attack flying troops. Spells are left out: they have their own two items, and
    almost every deck would pass on spells alone, so the check would say nothing.
  - _Win condition_: cards that go for towers: those that attack only buildings (except Ice Golem, Rune Giant and Suspicious Bush, which decks aren't built around), and Goblin Barrel,
    Graveyard, Miner, X-Bow, Mortar, Goblin Drill and Three Musketeers.
  - _Small spell_: up to 3 elixir, and its damage kills Skeletons and Bats (81 hitpoints at level 11).
  - _Big spell_: 4 or more elixir, and its damage kills a Musketeer or Wizard, or finishes a low tower.
  - _Neither_: spells that do no damage; and Rage and Freeze, by name, because their damage is incidental.
  - _Tank killer_: high damage to one target, or a cheap swarm that surrounds it.
  - _Swarm_ (added for `specs/006-deck-doctor-v2` FR-015): deploys 3 or more units at once, and one small spell
    kills every one of them at equal level. Spawners and buildings are not swarms.

- **Goblins are not in the small-spell test.** Zap and Giant Snowball leave a Goblin (202 hitpoints) alive, so asking for
  that kill would leave out standard small spells.
- **Spell damage at level 11**, from the Clash Royale wikis (December 2026, read through search results). Skeletons and
  Bats have 81 hitpoints, Musketeer 721, Wizard 755. Total damage to one troop that stays in the area:

  | Spell            | Damage | Role  | Note                                               |
  | ---------------- | ------ | ----- | -------------------------------------------------- |
  | Royal Delivery   | 437    | small | One site says 384                                  |
  | Arrows           | 366    | small |                                                    |
  | Vines            | 306    | small | Hits three troops at most                          |
  | The Log          | 268    | small | Ground only                                        |
  | Earthquake       | 252    | small | Ground only, over three ticks                      |
  | Barbarian Barrel | 215    | small | Ground only                                        |
  | Goblin Curse     | 210    | small | 35 a second for 6 seconds                          |
  | Zap              | 192    | small |                                                    |
  | Giant Snowball   | 179    | small |                                                    |
  | Rage             | 179    | none  | Incidental                                         |
  | Tornado          | 168    | small |                                                    |
  | Freeze           | 115    | none  | Incidental                                         |
  | Void             | 2,088  | big   | To a single target                                 |
  | Rocket           | 1,484  | big   |                                                    |
  | Lightning        | 1,057  | big   |                                                    |
  | Poison           | 736    | big   | Kills a Musketeer over its full time, not a Wizard |
  | Fireball         | 688    | big   | Kills neither; finishes a low tower (207 to it)    |

  Bats fly, so no ground-only spell can kill them. Those three are judged by their damage alone.

- **Swarm check at level 11** (December 2026). Every card that deploys 3 or more units, against the small spells above. Arrows does
  the most to each unit: 366, in three volleys of 122. Hitpoints are from `cr-api-data` (October 2023), except Guards:

  | Card                                | Hitpoints of its toughest unit | Swarm                     |
  | ----------------------------------- | ------------------------------ | ------------------------- |
  | Skeletons, Skeleton Army, Bats      | 81                             | yes                       |
  | Spear Goblins                       | 133                            | yes                       |
  | Goblins, Goblin Gang, Goblin Barrel | 202                            | yes                       |
  | Minions, Minion Horde               | 230                            | yes                       |
  | Guards                              | 81, under a shield of 256      | no: the shield saves them |
  | Royal Recruits                      | 532, under a shield            | no                        |
  | Zappies                             | 530 or more                    | no                        |
  | Barbarians                          | 670                            | no                        |
  | Three Musketeers                    | 720 or more                    | no                        |
  | Royal Hogs                          | 837 or more                    | no                        |
  | Rascals                             | 1,940, the boy                 | no                        |

  A shield takes the whole of the hit that breaks it. Supercell raised Guards' by 7% in January 2024 so that it withstands two
  Arrows volleys; the third breaks it and leaves the Guard alive. No card released since October 2023 deploys 3 or more units.

## R6. Suggestions (FR-013, FR-016)

- **Order**: gaps in FR-010's order, then cards, archetypes, levels, elixir, tilt; the first three are shown.
- **No repeats**: a win condition's card rate and archetype rate are the same battles and the same figure. When both fire,
  only the first in order is kept, so one fact doesn't take two of three places.
- **Air defence**: joined with the flying card or archetype that has the largest difference, cards before archetypes.
- **Swap**: the removed card must also not fill the missing role itself, or the swap would change nothing. A card with no
  stored name or cost can't be part of a swap: then only the gap is named.
- **"10 or more points"** is compared with whole numbers, before rounding.

## R7. The top-deck sample (FR-018 to FR-022)

- **Decision**: 07:15 UTC. `top-deck-sample` fetches both rankings and sends one `top-deck-batch` per 10 players, 2 minutes
  apart (F2 R3), and a `top-deck-finish` 10 minutes after the last. The finish adds the batches up.
- **Only the listed fields are stored**: the numbers of players and batches expected travel in the finish message.
- **Repeats**: a repeated batch replaces its own rows. A repeated finish finds its complete sample and does nothing. An older
  finish never replaces a newer sample.
- **Signals**: a failed ranking fetch or an incomplete sample sends `/fail`; a complete one sends success; a batch sends
  neither, but a failed log is still recorded and reported to Sentry.
- **Raw responses** use their own endpoint names, `polplayers` and `toplog`. As `battlelog` they would be replayed into the
  `battle` table, which FR-020 forbids. Replaying them stores nothing: their sample is over, and a newer one may exist.
- **Global ranking**: `/locations/global/pathoflegend/players`, the path the Phase 0 spike used.

## R8. Migration and storage

- Migration 0004 rebuilds the two raw tables for the CHECK, as 0003 did, copying every row.
- A top player's log is about 12 KB gzipped for 25 battles and 18 KB for 40 (measured on logs built from the recorded
  shape): 150 a day for 30 days is **about 55 to 80 MB** of D1's 500 MB, on top of F2's 100 to 250 MB. That could pass the
  300 MB watch level in the clan-sync runbook, whose advice applies.

## R9. Free-tier budget (SC-009)

| Limit (free)              | F4 adds per day                                          | With F1 to F3 |
| ------------------------- | -------------------------------------------------------- | ------------- |
| Game API calls            | 2 + up to 150                                            | ≈ 1,110       |
| Queue operations (10,000) | (1 + 15 + 1) × 3 = 51                                    | ≈ 10%         |
| D1 rows written (100,000) | < 1,000                                                  | < 11%         |
| D1 rows read (5,000,000)  | 20,000 a request at 5,000 battles: 25 requests = 500,000 | < 50%         |
| Outbound calls (50)       | ≤ 10 API + Sentry in a batch                             | —             |

The owner plays a few battles a day, so 5,000 is years away; reads fall in proportion.

## R10. UK hours (FR-012, FR-027)

- **Decision**: British Summer Time is worked out by its rule (01:00 UTC on the last Sundays of March and October), not
  with `Intl` for each battle, which is too slow for 5,000. A test compares it with `Intl` over ten years.

## R11. Web

- **Decision**: Plain links to `/deck-doctor`, `/deck-doctor?deck=…` and `/deck-doctor/battles?claim=…`. The back button works and no
  router is needed. The Worker already serves the app for any path.
