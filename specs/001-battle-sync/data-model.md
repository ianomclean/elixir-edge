# Data model: Battle sync (F1)

Phase 1 of [plan.md](./plan.md). D1 (SQLite) tables, declared in `apps/api/src/db/schema.ts` and generated into
`apps/api/migrations/0001_battle_sync.sql`. All times are UTC ISO-8601 text (`YYYY-MM-DDTHH:MM:SS.mmmZ`). JSON columns
are validated with Zod on write. Mapping rules are in [research.md](./research.md) R9.

## `battle`: one row per battle, kept indefinitely (FR-005, FR-007)

| Column            | Type             | Rules                                                                                                                  |
| ----------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `battle_id`       | text PK          | 64 lowercase hex chars; [contracts/battle-id.md](./contracts/battle-id.md). Never updated                              |
| `battle_time`     | text not null    | From the API `battleTime`, converted to ISO                                                                            |
| `stored_at`       | text not null    | When first stored: the fetch time of that response (so replay rebuilds identical rows); drives the 90-day tag deletion |
| `type`            | text not null    | API `type`, as given                                                                                                   |
| `game_mode_id`    | integer not null | API `gameMode.id`                                                                                                      |
| `game_mode_name`  | text not null    | API `gameMode.name`                                                                                                    |
| `mode_class`      | text not null    | `ladder_pol` \| `war` \| `other` (CHECK)                                                                               |
| `owner_crowns`    | integer not null | Crowns won by the owner's side                                                                                         |
| `opponent_crowns` | integer not null | Crowns won by the other side                                                                                           |
| `result`          | text not null    | `win` \| `loss` \| `draw` (CHECK), owner's point of view                                                               |

Indexes: `battle_time`, `stored_at`.

## `battle_player`: one row per player per battle (2 for 1v1, 4 for 2v2)

| Column              | Type                 | Rules                                                                                                           |
| ------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------- |
| `battle_id`         | text not null        | FK → `battle.battle_id`                                                                                         |
| `role`              | text not null        | `owner` \| `teammate` \| `opponent` (CHECK)                                                                     |
| `position`          | integer not null     | 0 or 1 within the role (two opponents in 2v2)                                                                   |
| `tag`               | text null            | Normalised tag. Owner: always set. Others: set on insert, set to NULL 90 days after `battle.stored_at` (FR-017) |
| `starting_trophies` | integer null         | Where given                                                                                                     |
| `trophy_change`     | integer null         | Trophy or Path of Legends change, where given                                                                   |
| `cards`             | text (JSON) not null | Array of `{ id, level, maxLevel, evolutionLevel \| null, slot: "evolution" \| "hero" \| null, position }`       |

PK `(battle_id, role, position)`. Index `(role, tag)` partial on `tag IS NOT NULL` for the retention update.
**No `name`, `clan_name` or `clan_tag` columns exist** (FR-007, FR-017).

### Write rule (idempotence, FR-006, FR-010)

One `DB.batch` per run: for each battle, `INSERT INTO battle … ON CONFLICT(battle_id) DO NOTHING`, then its players
with `INSERT INTO battle_player … ON CONFLICT DO NOTHING`. An existing battle (including one whose tags were deleted)
is left unchanged and its tags are not restored. New-battle count = battles whose `battle` insert changed a row.

## `profile_snapshot`: append-only (FR-008)

| Column              | Type                 | Rules                                               |
| ------------------- | -------------------- | --------------------------------------------------- |
| `id`                | integer PK           | autoincrement                                       |
| `player_tag`        | text not null        | Normalised owner tag                                |
| `taken_at`          | text not null        | The raw response's fetch time                       |
| `trophies`          | integer not null     |                                                     |
| `best_trophies`     | integer not null     |                                                     |
| `pol_league_number` | integer null         | `currentPathOfLegendSeasonResult.leagueNumber`      |
| `pol_trophies`      | integer null         | `currentPathOfLegendSeasonResult.trophies`          |
| `pol_rank`          | integer null         | `currentPathOfLegendSeasonResult.rank`              |
| `current_deck`      | text (JSON) not null | Same card shape as `battle_player.cards`            |
| `cards`             | text (JSON) not null | `[{ id, level, maxLevel, evolutionLevel \| null }]` |

Unique `(player_tag, taken_at)` with `ON CONFLICT DO NOTHING`, so replaying the same raw response adds nothing. No
UPDATE or DELETE is ever issued against this table.

## `raw_response`: 30 days, replay only (FR-009)

| Column           | Type             | Rules                                              |
| ---------------- | ---------------- | -------------------------------------------------- |
| `id`             | integer PK       |                                                    |
| `endpoint`       | text not null    | `battlelog` \| `player`                            |
| `tag`            | text not null    | Normalised tag fetched                             |
| `fetched_at`     | text not null    |                                                    |
| `sha256`         | text not null    | Of the uncompressed body                           |
| `body`           | blob not null    | gzip of the exact response text                    |
| `parser_version` | integer not null | `PARSER_VERSION` that last parsed it (research R6) |

Index `(endpoint, tag, fetched_at)`. A new body whose `sha256` equals the latest row for the same endpoint and tag is
not inserted. Deleted when `fetched_at` < now − 30 days.

## `quarantined_response`: 30 days, replay and owner export only (FR-018)

| Column        | Type                 | Rules                                                                  |
| ------------- | -------------------- | ---------------------------------------------------------------------- |
| `id`          | integer PK           |                                                                        |
| `endpoint`    | text not null        | `battlelog` \| `player`                                                |
| `tag`         | text not null        |                                                                        |
| `fetched_at`  | text not null        |                                                                        |
| `size_bytes`  | integer not null     | Uncompressed; must be ≤ 1,048,576 (larger bodies are never inserted)   |
| `sha256`      | text not null        | Unique with `endpoint`, so a repeated identical failure is stored once |
| `issues`      | text (JSON) not null | `[{ path: (string\|number)[], code: string }]`, no values or messages  |
| `body`        | blob not null        | gzip of the exact response text                                        |
| `status`      | text not null        | `pending` \| `replayed`                                                |
| `replayed_at` | text null            |                                                                        |

Deleted when `fetched_at` < now − 30 days regardless of status.

## `sync_run`: run history beyond the queue's 24 h (Key Entities)

| Column                       | Type             | Rules                                                                      |
| ---------------------------- | ---------------- | -------------------------------------------------------------------------- |
| `id`                         | integer PK       |                                                                            |
| `kind`                       | text not null    | `battle-sync`                                                              |
| `scheduled_time`             | text not null    | From the queue message                                                     |
| `started_at` / `finished_at` | text             |                                                                            |
| `outcome`                    | text not null    | `running` → `success` \| `failed`                                          |
| `include_profile`            | integer not null | 0/1                                                                        |
| `battles_fetched`            | integer null     |                                                                            |
| `battles_new`                | integer null     |                                                                            |
| `profile_stored`             | integer null     | 0/1                                                                        |
| `error_cause`                | text (JSON) null | `{ kind, status?, endpoint?, issueCount? }`; never a body, URL, key or tag |

Rows older than 90 days are deleted by retention.

## State transitions

- `sync_run.outcome`: `running` → `success` (every fetch validated and stored, retention done) or `failed` (any
  fetch, validation, storage or retention error; partial successes are still stored, edge case "profile succeeds but
  battle log fails").
- `quarantined_response.status`: `pending` → `replayed` (re-validated and stored); deleted at 30 days in either state.
- `battle_player.tag` (non-owner): set → NULL at 90 days; never back.

## Preview seed

`apps/api/seed/preview.sql` gains synthetic `battle`, `battle_player` and `profile_snapshot` rows built from the
fixtures' tags (`#PQL…`) and a synthetic battle ID. No rows in `raw_response` or `quarantined_response`.
