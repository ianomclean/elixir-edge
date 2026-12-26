# Data model: Today screen (F3)

Phase 1 of [plan.md](./plan.md). Tables are declared in `apps/api/src/db/schema.ts`; the migration is
`0003_today_screen.sql`. Times are UTC ISO-8601 text.

## `clan_ranking`: the ranking record, append-only (FR-015)

| Field          | Type    | Rule                                                 |
| -------------- | ------- | ---------------------------------------------------- |
| `clan_tag`     | text    | Normalised configured clan tag. PK with `fetched_at` |
| `fetched_at`   | text    | Fetch time (UTC)                                     |
| `rank`         | integer | ≥ 1, or NULL when not listed                         |
| `clans_listed` | integer | ≥ 1                                                  |

Deleted by the daily retention run once 48 hours old.

## `card` (FR-016)

| Field  | Type       | Rule                                            |
| ------ | ---------- | ----------------------------------------------- |
| `id`   | integer PK | The game's card ID                              |
| `name` | text       | Not empty; updated when a newer list changes it |

Never deleted.

## `headline`: at most one row (FR-017)

| Field          | Type       | Rule                                                                            |
| -------------- | ---------- | ------------------------------------------------------------------------------- |
| `id`           | integer PK | Always 1 (CHECK), so there is only ever one                                     |
| `title`        | text       | Plain text, 1 to 200 characters                                                 |
| `published_on` | text       | `YYYY-MM-DD`                                                                    |
| `link`         | text       | HTTPS; host exactly `supercell.com` or `www.supercell.com`; no userinfo or port |

## Changes to existing tables

- `raw_response.endpoint` and `quarantined_response.endpoint` CHECKs add `clanrankings` and `cards` (tables rebuilt,
  rows kept).
- `sync_run.kind` takes `clan-ranking-sync`, `card-list-sync` and `news-sync`. No new column.

## Read, never changed

`battle`, `battle_player`, `profile_snapshot`, `race_snapshot`, `race_clan`, `race_participant`, `sync_run`.
