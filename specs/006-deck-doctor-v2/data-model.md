# Data model: Deck doctor v2 and Today redesign (F4b)

Phase 1 of [plan.md](./plan.md). Declared in `apps/api/src/db/schema.ts`; migration `0005_deck_doctor_v2.sql`.

## `card` (F3 and F4, extended; FR-033)

| Field               | Type | Rule                                                                                       |
| ------------------- | ---- | ------------------------------------------------------------------------------------------ |
| `picture`           | text | The standard picture's address, or NULL. Starts with `https://api-assets.clashroyale.com/` |
| `picture_evolution` | text | The Evolution picture's, as above                                                          |
| `picture_hero`      | text | The Hero picture's, as above                                                               |

A live fetch updates them. Replay only adds cards that aren't stored, so it never replaces an address. An address that isn't HTTPS
from exactly that host is stored as NULL and reported.

## `top_deck_pair` (FR-038)

| Field              | Type    | Rule                                                           |
| ------------------ | ------- | -------------------------------------------------------------- |
| `sampled_at`       | text    | As `top_deck_sample`. PK with the next three                   |
| `batch`            | integer | ≥ 0, as `top_deck_sample`                                      |
| `win_condition_id` | integer | A win condition in the deck                                    |
| `card_id`          | integer | Another card of the same deck; never `win_condition_id` itself |
| `battles`          | integer | ≥ 1                                                            |
| `wins`             | integer | 0 to `battles`. A draw is a battle but not a win               |

Written, replaced and deleted with the sample's other rows, in the same transactions.

## Worked out, never stored

- **Ladder deck**: the deck used most in the last 50 counted ladder and Path of Legends battles.
- **War week**: its start time (research R4). **War deck**: number, cards, last use, whether played today.
- **Idea**: a card out, a card in, the cards lost to that it answers, and 1 to 3 reasons with their battles.
- **Level**: on the game's scale (research R7).

## Read, never changed

`battle`, `battle_player`, `profile_snapshot`, `race_snapshot`, `race_clan`, `race_participant`, `clan_ranking`, `headline`, `sync_run`.
