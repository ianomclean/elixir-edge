# Data model: Clan and river race sync (F2)

Phase 1 of [plan.md](./plan.md). D1 (SQLite) tables declared in `apps/api/src/db/schema.ts` and generated into
`apps/api/migrations/0002_clan_river_race_sync.sql`. Times are UTC ISO-8601 text (`YYYY-MM-DDTHH:MM:SS.mmmZ`), as in
F1. Mapping rules: [research.md](./research.md) R4, R5, R8, R9. Nothing below stores a player name except
`clan_member.name` (FR-004, SC-004).

## `clan_snapshot`: append-only (FR-003)

| Column              | Type             | Rules                               |
| ------------------- | ---------------- | ----------------------------------- |
| `id`                | integer PK       | autoincrement                       |
| `clan_tag`          | text not null    | Normalised `CR_CLAN_TAG`            |
| `taken_at`          | text not null    | Fetch time of `/clans/{tag}`        |
| `name`              | text not null    | Clan name (clan data, not personal) |
| `clan_score`        | integer not null |                                     |
| `clan_war_trophies` | integer not null |                                     |
| `member_count`      | integer not null | API `members`                       |

Unique `(clan_tag, taken_at)`; `ON CONFLICT DO NOTHING`. Kept indefinitely (no personal data).

## `clan_member`: one row per player who is or was a member (FR-004, FR-013, FR-014)

| Column          | Type          | Rules                                                                                      |
| --------------- | ------------- | ------------------------------------------------------------------------------------------ |
| `tag`           | text PK       | Normalised tag                                                                             |
| `name`          | text not null | Current name, updated when it changes. **The only place a player name is stored**          |
| `first_seen_at` | text not null | Fetch time of the first accepted list that held them (reset when a deleted player rejoins) |
| `left_at`       | text null     | NULL while a member. Set by a leave or inactivity (research R4); cleared by a rejoin       |

Index `left_at`. Deleted, with the rest of the player's data, 90 days after `left_at` (retention rule 2). The owner's
row never gets a `left_at`.

## `member_snapshot`: append-only (FR-004)

| Column      | Type             | Rules                                      |
| ----------- | ---------------- | ------------------------------------------ |
| `id`        | integer PK       | autoincrement                              |
| `tag`       | text not null    | The member's tag                           |
| `taken_at`  | text not null    | Fetch time of `/clans/{tag}/members`       |
| `role`      | text not null    | API `role` as given (`member`, `elder`, …) |
| `trophies`  | integer not null |                                            |
| `donations` | integer not null | Donations this week                        |
| `last_seen` | text not null    | API `lastSeen` as ISO                      |

Unique `(tag, taken_at)`; `ON CONFLICT DO NOTHING`. Never modified. Deleted with the member.

## `race_snapshot`: append-only (FR-005 – FR-008)

| Column         | Type          | Rules                                                                              |
| -------------- | ------------- | ---------------------------------------------------------------------------------- |
| `id`           | integer PK    | autoincrement                                                                      |
| `clan_tag`     | text not null | The synced clan                                                                    |
| `taken_at`     | text not null | Fetch time                                                                         |
| `period_type`  | text not null | API `periodType` as given (`training`, `warDay`, `colosseum`), or `none` (no race) |
| `period_index` | integer null  | API `periodIndex`; NULL for `none`                                                 |

Unique `(clan_tag, taken_at)`; index `taken_at` (the scheduler reads the latest).

## `race_clan`: the clans in a race snapshot (FR-008)

| Column             | Type             | Rules                                              |
| ------------------ | ---------------- | -------------------------------------------------- |
| `snapshot_id`      | integer not null | FK → `race_snapshot.id`                            |
| `clan_tag`         | text not null    |                                                    |
| `name`             | text not null    |                                                    |
| `fame`             | integer not null |                                                    |
| `decks_used_today` | integer not null | Σ participants' `decksUsedToday`                   |
| `finish_time`      | text null        | ISO, only when the clan has finished (research R8) |

PK `(snapshot_id, clan_tag)`. No participant data of other clans exists anywhere.

## `race_participant`: the synced clan's participants (FR-007)

| Column             | Type             | Rules                   |
| ------------------ | ---------------- | ----------------------- |
| `snapshot_id`      | integer not null | FK → `race_snapshot.id` |
| `tag`              | text not null    | Participant tag         |
| `fame`             | integer not null |                         |
| `decks_used_today` | integer not null |                         |
| `decks_used`       | integer not null | Decks used this race    |

PK `(snapshot_id, tag)`; index `tag`. No name. Deleted with the member (rule 2), or 90 days after the snapshot for a
tag with no `clan_member` row (rule 4).

## `finished_race` and `finished_race_clan`: the race log (FR-009)

`finished_race`: `id` integer PK autoincrement; `season_id` integer not null; `section_index` integer not null;
`finished_at` text not null (`createdDate` as ISO); `trophy_change` integer null (the synced clan's standing). Unique
`(season_id, section_index)`.

`finished_race_clan`: `race_id` FK → `finished_race.id`; `rank` integer not null; `clan_tag` text not null; `name`
text not null; `fame` integer not null. PK `(race_id, clan_tag)`. Kept indefinitely (no personal data).

## Changes to F1 tables

| Table                  | Change                                                                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `battle_player`        | `role` CHECK adds `member` (the clan member whose log a battle without the owner was first stored from; research R5). New index `(tag)` where `tag IS NOT NULL` for retention rule 2. Table rebuilt; rows copied unchanged                                         |
| `battle`               | No column change. For a battle with a `member` row, `owner_crowns`, `opponent_crowns` and `result` are from that member's side                                                                                                                                     |
| `raw_response`         | `endpoint` CHECK adds `clan`, `members`, `currentriverrace`, `riverracelog`. Table rebuilt                                                                                                                                                                         |
| `quarantined_response` | Same endpoint change. Table rebuilt                                                                                                                                                                                                                                |
| `sync_run`             | `kind` ∈ `battle-sync`, `clan-sync`, `river-race-sync`, `race-log-sync`, `member-battle-sync`. New nullable `members_listed`, `members_joined`, `members_left`. `battles_fetched`/`battles_new` also count member battle runs. `include_profile` is 0 for F2 kinds |

## Retention (research R6), daily from the race-log job

| Data                                                         | Rule                                                                                                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `raw_response`, `quarantined_response`                       | Deleted 30 days after `fetched_at` (FR-015)                                                                                                   |
| A departed member (`left_at` < now − 90 days, not the owner) | `clan_member`, `member_snapshot`, `race_participant` rows deleted; battles with no keeper deleted; their tag set to NULL in the rest (FR-014) |
| Non-owner tags in battles stored > 90 days ago               | Set to NULL unless the tag has a `clan_member` row (FR-012)                                                                                   |
| `race_participant` with no `clan_member` row                 | Deleted 90 days after the snapshot                                                                                                            |
| `sync_run`                                                   | Deleted after 90 days                                                                                                                         |
| Snapshots and battles of the owner, current members          | Kept                                                                                                                                          |

A keeper is a `battle_player` row with `role = 'owner'`, or whose tag belongs to a current member or to a former member
whose `left_at` is within the last 90 days.

## Validation

New Zod schemas in `src/ingest/schemas.ts`: `ClanMembersSchema` (`{ items: ClanMember[] }`), `RiverRaceLogSchema`,
and `CurrentRiverRaceSchema` extended with `periodIndex`, participants' `decksUsedToday` and clans' optional
`finishTime`. Every row is built from validated data only; rows are validated with strict Zod objects before insert,
as F1's `normaliseProfile` does.
