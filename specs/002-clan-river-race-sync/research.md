# Research: Clan and river race sync (F2)

Phase 0 of [plan.md](./plan.md). Each decision resolves an open point in the Technical Context or a constraint the spec
leaves to the plan. F1's decisions ([001 research.md](../001-battle-sync/research.md)) still apply unless one below
replaces them.

## R1. Scheduling every cadence from the existing cron

- **Decision**: Keep the single `*/15 * * * *` cron. `scheduled()` calls a pure `planJobs(scheduledTime, state)` that
  returns the messages for the tick, where `state` is read from D1 first: the latest race snapshot (period and time)
  and the current members except the owner. On each tick:

  | Job                  | When (UTC)                                                                                              |
  | -------------------- | ------------------------------------------------------------------------------------------------------- |
  | `battle-sync` (F1)   | Every tick, unchanged                                                                                   |
  | `clan-sync`          | Minutes 0 and 30                                                                                        |
  | `river-race-sync`    | Minute 0; and at minutes 15, 30 and 45 when it is a war day (R2)                                        |
  | `member-battle-sync` | Even hours, minute 15: one message per 10 members (R3)                                                  |
  | `race-log-sync`      | Once a day at 11:45, after the weekly race ends (about 09:30–10:00 UTC on Mondays); runs retention (R6) |

- **Rationale**: Every interval in the spec is a multiple of 15 minutes, so no new cron (a tier-3 `wrangler.jsonc`
  change) is needed. Deciding in `scheduled()` sends no message for a skipped race fetch, so no queue operation, health
  ping or `sync_run` row is spent on it. Each job's ticks avoid the others where possible (member battles at :15, clan at
  :00/:30), keeping each queue batch small.
- **Alternatives**: Separate crons (tier 3, and the free plan allows only 5 per account); always enqueue the race and let
  the consumer skip (spends queue operations and makes "skipped" a run outcome).

## R2. War-day decision (FR-006)

- **Decision**: `isWarDay(latest, now)`: no race snapshot, or the latest is older than 2 hours → war day. Otherwise its
  `period_type`: `training` and `none` → not a war day; `warDay`, `colosseum` or any other value → war day.
- **Rationale**: The spec's rule, with unknown future period types treated as war days, so a new type costs extra calls
  rather than missed data. `none` is the period recorded when the clan is in no race (spec edge case); polling hourly
  then is enough.
- **Alternatives**: Deriving the day from the weekday (the race calendar has shifted before).

## R3. Member battle jobs and the per-invocation limits (FR-010)

- **Decision**: At even hours, `scheduled()` lists current members (`left_at IS NULL`) other than the owner, ordered by
  tag, splits them into chunks of `MEMBER_BATTLE_JOB_SIZE = 10`, and sends one `member-battle-sync` message per chunk
  carrying the chunk's tags. Chunk _i_ is sent with `delaySeconds = 120 × i`, so each arrives in its own consumer batch.
- **Rationale**: The consumer's `max_batch_size` is 10 (tier-3 `wrangler.jsonc`), so one invocation could otherwise
  take every chunk at once and pass the free plan's 50 outbound calls per invocation (3 chunks = 30 calls, 5 = 50).
  Staggering keeps each invocation at ≤ 10 game API calls plus one ping. Tags in the message are not secret (they are
  stored in D1 anyway) and are never logged. A member who left between scheduling and the run is still fetched once;
  harmless.
- **CPU**: Parsing and validating 10 logs (~660 KB each before parse) may pass the free 10 ms CPU limit. The size is
  one constant: if `wrangler tail` shows the limit hit (quickstart §3), lower it (the spec says "at most 10").
- **Alternatives**: Message holding a chunk index (the member list can change between scheduling and the run).

## R4. The member list, joins and leaves (FR-002, FR-004, FR-013)

- **Decision**: A clan sync makes two calls: `GET /clans/{tag}` (clan snapshot) and `GET /clans/{tag}/members`
  (member list). Each is validated separately; whatever validated is stored (as F1 does for the profile). Only a valid
  member list drives membership:
  1. **Plausibility**: `n = items.length`; `previous` = the count of current members (`clan_member.left_at IS NULL`).
     If `n = 0`, or `previous > 0` and `n < previous / 2`, the list is **not accepted**: no member snapshot, join, leave
     or name change is stored, and the run fails with cause `implausible_member_list`.
  2. **Joins**: a listed tag with no `clan_member` row gets one (`first_seen_at` = fetch time, `left_at` NULL), unless
     inactive (step 4).
  3. **Leaves**: a current member (not the owner) missing from the list gets `left_at` = fetch time.
  4. **Inactive**: a listed member whose `lastSeen` is more than 90 days before the fetch is treated as having left:
     `left_at` is set to the fetch time if not already set. No row is created for an inactive player who has none. No
     member snapshot is stored for an inactive member, and their log is not fetched.
  5. **Rejoins**: a listed, active player whose `left_at` is set gets `left_at` cleared; a player whose row was deleted
     gets a new row (nothing restored).
  6. **Names**: `clan_member.name` is updated when it differs; names are stored nowhere else.
  7. **Snapshots**: one `member_snapshot` per listed active member.
  8. **The owner** is never given a `left_at`. A warning `clan_sync.owner_not_listed` is logged when absent.
- **Rationale**: "Previous" is the last _accepted_ list: comparing with the last fetched list would let a persisting
  glitch through on its second run. Counting current members needs no extra storage. Not creating rows or snapshots
  for inactive players avoids a loop of re-creating and deleting data about someone who is not playing. Keeping the
  inactive player's `left_at` while listed is what makes the 90 days run (FR-013 says "treated as having left").
- **Risk**: if the clan really loses more than half its members at once, every run fails until the owner acts
  (runbook: wait for the list to recover, or temporarily mark departures by hand).
- **Alternatives**: `/clans/{tag}` alone (it includes `memberList`, but the spec fixes two calls and the members
  endpoint is the one meant for the list).

## R5. Battles from clanmates' logs (FR-011, FR-012)

- **Decision**: For each battle in a member's log: if the owner is in it, use F1's `normaliseBattle(b, ownerTag)`, so
  the rows are identical to F1's whichever log it came from. Otherwise `normaliseMemberBattle(b, memberTag)`: the
  member whose log it is gets the new role `member` (position 0), their side's other players `teammate`, the other side
  `opponent`; `owner_crowns`/`opponent_crowns` and `result` are from the member's side. Same battle ID
  (contracts/battle-id.md), same `INSERT … ON CONFLICT DO NOTHING`, so a battle is stored once whichever log comes
  first. `battle_player.role` gains `member` (CHECK changed, table rebuilt in the migration).
- **Rationale**: "The owner's tag and owner role are replaced by the tags of the clan members in it" while every
  query for the owner's battles keeps working (`role = 'owner'`). Every clan member in the battle keeps their tag
  under the membership rule (R6), whatever their role.
- **Alternatives**: A `pov_tag` column on `battle` (a second copy of a tag to delete); storing a member battle from
  each log (duplicates).

## R6. Retention for departed members, and moving retention to a daily run (FR-012, FR-014, FR-015)

- **Decision**: `runRetention` gains two rules and runs **once a day from the race-log job** instead of on every
  battle sync:
  1. Raw and quarantined responses older than 30 days: deleted (unchanged).
  2. **Departed members** (`left_at` older than 90 days, never the owner) — only when at least one exists: in one
     `DB.batch`, (a) delete battles (players then battle) in which a departed member played and no _keeper_ did, where a
     keeper is a `battle_player` row with `role = 'owner'` or a tag of a current member or of a former member within
     their 90 days; (b) set the departed tags to NULL in the remaining battles; (c) delete their `member_snapshot`,
     `race_participant` and `clan_member` rows.
  3. **Other tags** (F1 FR-017, now FR-012): set non-owner tags to NULL in battles stored more than 90 days ago, except
     tags with a `clan_member` row (current members, and former members still within their 90 days, whom rule 2 handles
     when their time comes).
  4. **Race participants who were never recorded as members** (for example, players who left before F2 started): their
     `race_participant` rows are deleted 90 days after the snapshot.
  5. `sync_run` rows older than 90 days: deleted (unchanged).
- **Rationale**: F1's tag rule scans `battle_player`. With clanmates' battles (~1,500 rows a day) that table reaches
  ~500,000 rows in a year; scanning it 96 times a day would pass D1's free 5,000,000 rows read per day within months
  (constitution XI). Once a day keeps it under 10% for years, and the spec's limits (90 days, SC-004's 91 days) allow a
  day's lag. The departed-member pass touches only battles of departed tags (index on `battle_player(tag)`). The order
  2 → 3 matters: rule 3 would otherwise keep a departed member's tag only to have rule 2 handle it the same run.
  Running in the race-log job means a failed retention alerts through `race-log-sync` (48 hours).
- **Changed F1 behaviour**: `runBattleSync` no longer calls retention (F1 test "runBattleSync runs retention" moves to
  the race-log job). Raw responses are now deleted within a day after 30 days rather than within 15 minutes.
- **Alternatives**: Windowed tag rule on `battle.stored_at` every run (a missed window would keep tags forever);
  a separate retention job with its own health check (the spec lists four checks).

## R7. Raw responses and replay for the new endpoints (FR-015)

- **Decision**: `raw_response.endpoint` and `quarantined_response.endpoint` CHECKs gain `clan`, `members`,
  `currentriverrace` and `riverracelog` (tables rebuilt; no data change). Member battle logs use the existing
  `battlelog` endpoint with the member's tag. Each fetch keeps its raw response with F1's hash de-duplication, and an
  invalid one is quarantined. Replay dispatches by endpoint: battle logs by tag (owner → F1 path, else the member path);
  clan → clan snapshot; members → member snapshots for players who still have a `clan_member` row only, **never**
  joins, leaves or name changes (an old list must not change membership, and deleted data must not come back); race →
  race snapshot; race log → finished races. Every path is `ON CONFLICT DO NOTHING` on a natural key, so replay never
  duplicates.
- **Raw data and the 90-day promise** (spec "Notes for the plan"): raw and quarantined responses hold names and tags
  of clanmates, opponents and other clans' participants. They are kept **only for replay and owner-made fixtures**,
  are read **only by the replay job and the owner** (export script, names and tags replaced before a fixture is made),
  and are **deleted 30 days after they were fetched** (rule 1 above). So they never outlive the 90-day promise: no raw
  copy of a player's data exists more than 30 days after it was fetched, well before 90 days after they leave. The
  existing architecture test keeps every other module away from both tables.
- **Storage**: ~290 member logs a day at ~50 KB gzip each is up to ~14 MB a day before de-duplication; logs that did
  not change since the last fetch are not kept again. Realistically 100–250 MB across 30 days, plus F1's. This is the
  main risk to D1's 500 MB per database (not a daily limit, so no ADR under constitution XI). The run logs raw bytes
  kept, and the runbook tells the owner to watch the database size. If it passes 300 MB the fallback needs a spec change
  (shorter raw retention for clanmates' logs) or a tier-3 change (an R2 bucket).

## R8. River race mapping (FR-007, FR-008)

- **Decision**: From `currentriverrace`: snapshot `period_type` = `periodType`, `period_index` = `periodIndex`. One
  `race_clan` row per clan in `clan` + `clans` (de-duplicated by tag, the synced clan included): tag, name, fame,
  `decks_used_today` = Σ participants' `decksUsedToday`, `finish_time` from `finishTime` when present and not the API's
  "not finished" placeholder (year 1969/1970). One `race_participant` row per participant of the synced clan (the clan
  whose tag is `CR_CLAN_TAG`): tag, fame, `decksUsedToday`, `decksUsed`. Other clans' participants are summed then
  dropped. A 404 for the current race, or `state` `notInWar`, stores a snapshot with `period_type` `none` and no clans,
  and the run succeeds.
- **Schema**: `periodIndex`, `decksUsedToday` and `finishTime` become declared (optional where the API omits them).

## R9. Race log mapping (FR-009)

- **Decision**: `GET /clans/{tag}/riverracelog` → `items[]` of `{ seasonId, sectionIndex, createdDate, standings[] }`,
  each standing `{ rank, trophyChange, clan: { tag, name, fame, participants[] } }`. One `finished_race` per
  `(season_id, section_index)`: `finished_at` = `createdDate` as ISO, `trophy_change` = the synced clan's standing's
  `trophyChange`. One `finished_race_clan` per standing: rank, tag, name, fame. `participants` are never read beyond
  validation. Insert with `ON CONFLICT DO NOTHING` on `(season_id, section_index)`.
- **Rationale**: Season and section identify a race uniquely and are what the River race screen groups by.

## R10. Health checks, errors and run records (FR-016, FR-017)

- **Decision**: The consumer maps each kind to its secret (`clan-sync` → `HC_CLAN_SYNC_URL`, `river-race-sync` →
  `HC_RIVER_RACE_SYNC_URL`, `race-log-sync` → `HC_RACE_LOG_SYNC_URL`, `member-battle-sync` →
  `HC_MEMBER_BATTLE_SYNC_URL`) and wraps the run in the existing `withHealthcheck`. Failures throw the existing
  `SyncError` (message now `Sync failed: …`, detail unchanged plus the new kinds `implausible_member_list` and
  `missing_clan_tag`). `sync_run` gains nullable `members_listed`, `members_joined`, `members_left`; `kind` takes the
  new job names. Logs follow F1's form (`<job>.run` with counts only).
- **Caching (FR-001, MAY)**: not built. A retried or overlapping job within the interval at most repeats a call, and
  hash de-duplication means it stores nothing twice.

## R11. Free-tier budget (SC-006)

| Limit (free)                       | F1 + F2 per day                                                                                     | Share        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- | ------------ |
| Game API calls                     | F1 144 + clan 96 + race ≤ 96 + race log 1 + member logs ≤ 12 × 49 ≈ 590 → ≈ 930                     | ≈ 0.01 req/s |
| Outbound calls per invocation (50) | ≤ 10 API + 1 ping + Sentry (R3)                                                                     | ≤ 25%        |
| Queue operations (10,000)          | (96 + 48 + ≤ 96 + 1 + ≤ 60) messages × 3 ≈ 900                                                      | ≈ 9%         |
| D1 rows written (100,000)          | ≈ 1,200 member snapshots + 3,000 race rows + ~1,800 battle rows + ~400 raw + ~300 runs + F1 ≈ 7,500 | < 10%        |
| D1 rows read (5,000,000)           | Scheduling reads (≤ 50 rows × 96), dedupe lookups, daily retention scan (R6)                        | < 15%        |
| D1 storage (500 MB)                | Raw responses at peak (R7) + tables                                                                 | see R7       |
