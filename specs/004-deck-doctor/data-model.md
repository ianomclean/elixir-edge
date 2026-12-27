# Data model: Deck doctor (F4)

Phase 1 of [plan.md](./plan.md). Declared in `apps/api/src/db/schema.ts`; migration `0004_deck_doctor.sql`. Times are UTC
ISO-8601 text.

## `card` (F3, extended; FR-017)

| Field         | Type    | Rule                                                                            |
| ------------- | ------- | ------------------------------------------------------------------------------- |
| `elixir_cost` | integer | ≥ 0; NULL where the game gives none. A live fetch updates it; replay never does |

## `top_deck_sample` (FR-019, FR-021)

| Field          | Type    | Rule                                                                     |
| -------------- | ------- | ------------------------------------------------------------------------ |
| `sampled_at`   | text    | The sample's scheduled time. PK with `batch`                             |
| `batch`        | integer | ≥ 0. 0: the complete sample; 1 and up: one batch of a sample in progress |
| `players_read` | integer | ≥ 0. Logs read, with or without a usable deck                            |

## `top_deck_win_condition` (FR-019)

| Field            | Type    | Rule                                     |
| ---------------- | ------- | ---------------------------------------- |
| `sampled_at`     | text    | PK with `batch` and `card_id`            |
| `batch`          | integer | As above                                 |
| `card_id`        | integer | A win condition on the role list         |
| `decks`          | integer | ≥ 1. Sampled decks using it              |
| `average_elixir` | real    | > 0. Mean of those decks' average elixir |

A deck with two win conditions counts under each. No player's tag, name or deck is stored.

**States**: starting a sample deletes every row with `batch` > 0. Each batch replaces its own rows. The finish, when at least
90% of players were read, writes `batch` 0 and deletes everything else in one transaction. The screen reads `batch` 0 only.

## Changes to existing tables

- `raw_response.endpoint` and `quarantined_response.endpoint` CHECKs add `polplayers` (tag `-`) and `toplog` (tables
  rebuilt, rows kept).
- `sync_run.kind` takes `top-deck-sample`, `top-deck-batch` and `top-deck-finish`. No new column.

## Worked out, never stored

- **Record**: one of the owner's battles: row number, time, result, and, when it counts (one player and one 8-card deck a side),
  mode, deck, opponent's card IDs and level gap in eighths.
- **Deck**: 8 card IDs ascending, each with `e` or `h` for its slot.
- **Claim**: a name and a filter over records (contracts/deck-doctor-api.md).

## Read, never changed

`battle`, `battle_player`, `profile_snapshot`.
