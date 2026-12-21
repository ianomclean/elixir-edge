---
description: "Task list for F2 Clan and river race sync"
---

# Tasks: Clan and river race sync (F2)

**Input**: Design documents from `/specs/002-clan-river-race-sync/` (plan.md, spec.md, research.md, data-model.md,
contracts/sync-jobs.md, quickstart.md)

**Tests**: Required. CLAUDE.md says "Write the failing test first", so every task starts with its failing test(s).
Tests use recorded synthetic fixtures (`#PQL` tags, `Test Player NNN` names) and the synthetic `BATTLE_ID_KEY`; nothing
calls the real API.

**Organization**: One task = one `ready` issue = one commit. Each task lists the spec acceptance scenarios (AS) it
makes pass. Paths are relative to the repository root; `api/` means `apps/api/`.

**Issues**: T001–T021 are ianomclean/elixir-edge#75 to #95, in order (T*n* is #(74 + _n_)).

**Owner steps** (not tasks; plan.md "Owner steps"): create the three new Healthchecks checks and their Worker secrets;
set `clan-sync` to period 30 min, grace 30 min.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task serves (US1–US5)

---

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 [P] Add the secrets `HC_RIVER_RACE_SYNC_URL?`, `HC_RACE_LOG_SYNC_URL?`, `HC_MEMBER_BATTLE_SYNC_URL?` and the F2 message interfaces (`ClanSyncMessage`, `RiverRaceSyncMessage`, `RaceLogSyncMessage`, `MemberBattleSyncMessage`, contracts/sync-jobs.md "Queue messages"; not yet in the `JobMessage` union) to `api/src/env.ts`; add the three secret names to the Secrets row in `docs/architecture/README.md`. Test first: `api/test/env.test.ts` asserts the test env sets none of the four `HC_*` URLs, so no test can ping a real check (FR-016)
- [x] T002 [P] Add synthetic F2 fixtures built by a committed script `api/test/fixtures/build-f2-fixtures.ts`: `members.json` (the `/clans/{tag}/members` shape `{ items, paging }`, from `clan.json`'s `memberList`, the owner `#PQL00000` included), `currentriverrace-training.json` (from `currentriverrace.json` with `periodType: "training"`, five clans, `decksUsedToday` set), `riverracelog.json` (two finished races, five standings each, participants included) and `battlelog-member.json` (a clanmate's log from `battlelog.json` templates: battles against never-members, one against clanmate `#PQL00028`, one against the owner identical to `battlelog-overlap-a.json`'s first battle seen from the other side); add `api/test/support/f2.ts` helpers that derive member lists of any size, with leaves, renames and old `lastSeen`, from `members.json`. Test first: `api/test/fixtures/fixtures.test.ts` lists the new fixtures and they hold only synthetic tags and names (constitution VIII)

---

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T003 Add to `api/src/db/schema.ts` the tables of data-model.md, `clan_snapshot`, `clan_member` (`clan_member.left_at` nullable, index), `member_snapshot`, `race_snapshot` (`race_snapshot.period_index` nullable, index `taken_at`), `race_clan` (`race_clan.finish_time` nullable), `race_participant` (index `tag`), `finished_race` (`finished_race.trophy_change` nullable, unique `(season_id, section_index)`), `finished_race_clan`, and the F1 changes of data-model.md "Changes to F1 tables" (`battle_player.role` CHECK adds `member`, index on `battle_player.tag`; `raw_response.endpoint` and `quarantined_response.endpoint` CHECKs add four endpoints; `sync_run.members_listed`, `sync_run.members_joined`, `sync_run.members_left`); generate `api/migrations/0002_clan_river_race_sync.sql` (rebuilt tables keep every row); add synthetic rows for the new tables to `api/seed/preview.sql`; update the Data model table in `docs/architecture/README.md`. Test first: `api/test/db/schema.test.ts` asserts the tables and indexes exist, no new table has a `name` column except `clan_member`, `race_clan`, `finished_race_clan` and `clan_snapshot`, CHECKs accept `member` and the new endpoints and still reject unknown values, and a `battle_player` row written before the migration survives it; `api/test/seed.test.ts` still passes
- [x] T004 [P] Extend `api/src/ingest/schemas.ts` (`ClanMembersSchema`, `RiverRaceLogSchema`; `CurrentRiverRaceSchema` gains `periodIndex`, participants' `decksUsedToday`, clans' optional `finishTime`) and add `fetchClan`, `fetchClanMembers`, `fetchCurrentRiverRace`, `fetchRiverRaceLog` to `api/src/ingest/client.ts` with F1's `FetchResult` shape; add the members and race-log routes to `api/src/ingest/fixtures.ts`. Test first in `api/test/ingest/client.test.ts`: each new fixture → `ok: true` with the exact raw text and the encoded clan tag in the path; a member without `lastSeen` → `ok: false` with `{path, code}` issues; throttle and 429 backoff unchanged (FR-001)
- [x] T005 Extend `Endpoint` in `api/src/ingest/raw-store.ts` with `clan`, `members`, `currentriverrace`, `riverracelog`, and add `api/src/ingest/sync-run.ts`: the run lifecycle of contracts/sync-jobs.md shared by F2 jobs (`startRun(db, kind, scheduledTime, startedAt)`, `finishRun(db, id, summary)`, `fetchStep` that classifies HTTP errors, quarantines invalid responses with `<job>.quarantined` logs and records the first failure) and the new `SyncErrorKind`s `implausible_member_list` and `missing_clan_tag`; `SyncError` messages become `Sync failed: …`. Test first: `api/test/ingest/sync-run.test.ts`: a `sync_run` row goes `running` → `success`/`failed` with `error_cause` JSON holding only `{kind, status?, endpoint?, issueCount?}`; a quarantined `clan` response is stored with its endpoint; nothing logged contains a fixture name or tag (FR-015, FR-016, FR-017)

**Checkpoint**: Tables, client and shared run code ready.

---

## Phase 3: User Story 1 - The clan's war is tracked live (Priority: P1) 🎯 MVP

**Goal**: A race snapshot every 15 minutes on war days, hourly otherwise.

**Independent Test**: Run the river race sync against the colosseum and training fixtures and evaluate `planJobs` at
each tick (quickstart.md §1).

- [x] T006 [P] [US1] Implement `api/src/ingest/river-race.ts`: `normaliseRace(race, clanTag, takenAt)` → rows for data-model.md `race_snapshot` (`race_snapshot.period_type`, `race_snapshot.period_index`), `race_clan` (one per clan in `clan` + `clans`, `race_clan.decks_used_today` summed, `race_clan.finish_time` per research R8) and `race_participant` (the synced clan only), validated with strict Zod objects; `storeRaceSnapshot(db, rows)` in one `DB.batch` with `ON CONFLICT DO NOTHING`. Test first: `api/test/ingest/river-race.test.ts`: four clans and their figures from `currentriverrace.json`, five from the training fixture; participants stored only for the synced clan; the serialised rows contain no participant name and no other clan's participant tag; storing the same snapshot twice keeps one (US1 AS 1, 2)
- [x] T007 [US1] Implement `api/src/ingest/river-race-sync.ts` `runRiverRaceSync(env, message, deps)` with `sync-run.ts`: fetch, quarantine an invalid response (nothing stored), store the snapshot on every valid fetch, keep raw unless unchanged, a 404 or `state: "notInWar"` → a `none` snapshot and success; log `river_race_sync.run`. Test first: `api/test/ingest/river-race-sync.test.ts`: success stores one snapshot and a `success` run; an invalid body → no snapshot, one quarantined row, run `failed` with `validation`, `SyncError` thrown; 404 → `none` snapshot, success; 500 → failed `api_error` (US1 AS 1, 5; edge cases)
- [x] T008 [US1] Add `planJobs(scheduledTime, state)` and `isWarDay(latest, now)` (research R1, R2) to `api/src/jobs.ts`: battle-sync every tick, river-race at minute 0 and, on war days, at 15/30/45; `scheduleJobs` reads the latest `race_snapshot` first and logs `cron.jobs`; add `river-race-sync` to `JobMessageSchema` and the `JobMessage` union and dispatch it inside `withHealthcheck(env.HC_RIVER_RACE_SYNC_URL, …)`. Test first: `api/test/ingest/schedule.test.ts`: war or colosseum snapshot → race at every tick; training or `none` → minute 0 only; no snapshot, or one older than 2 hours → every tick; `api/test/ingest/f2-jobs.test.ts`: a river-race message pings its own check URL (and `/fail` on failure, with one Sentry capture holding no tag or URL), never F1's (US1 AS 3, 4; FR-005, FR-006, FR-016)

**Checkpoint**: The race is tracked and monitored.

---

## Phase 4: User Story 2 - Clan and member stats are kept over time (Priority: P1)

**Goal**: A clan snapshot and member snapshots every 30 minutes; members recorded as they join.

**Independent Test**: Sync two member-list fixtures at different times; check snapshots appended and only the listed
fields stored (quickstart.md §1).

- [x] T009 [P] [US2] Implement `api/src/ingest/membership.ts` `planMembership({ list, current, ownerTag, fetchedAt })` (pure, research R4 steps 2, 6, 7): joins for unseen tags (`clan_member.first_seen_at` = fetch time), renames, one data-model.md `member_snapshot` row per listed member (`member_snapshot.last_seen` as ISO), never a name in a snapshot. Test first: `api/test/ingest/membership.test.ts`: a new tag joins at the fetch time; a changed name is one rename; snapshot rows hold exactly tag, role, trophies, donations and last seen (US2 AS 1, 2, 4)
- [x] T010 [US2] Implement `api/src/ingest/clan-sync.ts` `runClanSync(env, message, deps)`: fetch clan and member list independently, append the data-model.md `clan_snapshot` row, apply `planMembership` in one `DB.batch` (insert members, update names, insert snapshots with `ON CONFLICT DO NOTHING`), keep raw, record `sync_run.members_listed` and `sync_run.members_joined`, log `clan_sync.run` and `clan_sync.owner_not_listed`. Test first: `api/test/ingest/clan-sync.test.ts`: two syncs at different times → two clan snapshots and two member snapshots each, the first unchanged; the name lives only in `clan_member`; an invalid clan or member list → that response quarantined, nothing derived from it, run failed, no member marked as left (US2 AS 1, 2, 3, 4, 5)
- [x] T011 [US2] Add `clan-sync` at minutes 0 and 30 to `planJobs`, to `JobMessageSchema` and the union, and dispatch it with `HC_CLAN_SYNC_URL` in `api/src/jobs.ts`. Test first in `api/test/ingest/schedule.test.ts` and `api/test/ingest/f2-jobs.test.ts`: clan-sync at :00/:30 only; its run pings the clan-sync check (FR-002, FR-016)

**Checkpoint**: Clan history accumulates.

---

## Phase 5: User Story 3 - A non-member's data is deleted 90 days after they leave (Priority: P1)

**Goal**: Leaves are recorded safely and departed members' data is deleted 90 days later.

**Independent Test**: Store a member's records, sync a list without them, run retention at 89 and 91 days
(quickstart.md §1).

- [x] T012 [US3] Extend `planMembership` and `runClanSync` (research R4 steps 1, 3, 4, 5, 8): plausibility (`implausible_member_list`: nothing about membership stored, run failed, warning logged), leaves at the fetch time (`clan_member.left_at`), inactivity over 90 days, rejoins clearing `left_at`, the owner never leaving; record `sync_run.members_left`. Test first in `api/test/ingest/membership.test.ts` and `api/test/ingest/clan-sync.test.ts`: missing member → `left_at` set, data kept; 40 → 15 or 0 members → nobody left, run failed; inactive listed member → left, no snapshot; rejoin within 90 days → `left_at` NULL; owner missing → no `left_at` and a warning (US3 AS 1, 4, 6, 7, 8; FR-013)
- [x] T013 [US3] Extend `api/src/ingest/retention.ts` with research R6 rules 2–4: departed members (`clan_member`, `member_snapshot`, `race_participant` deleted; battles without a keeper deleted; their tag NULL elsewhere), the F1 tag rule sparing tags with a `clan_member` row, never-member participants after 90 days; return and log the new counts. Test first: `api/test/ingest/retention.test.ts`: at 89 days everything is kept, at 91 it is gone; a battle with the owner, with a current member, or with a former member at 60 days keeps every field but the departed tag; a battle against a never-member within F1's window is deleted whole; a deleted player who rejoins is a new member with nothing restored; a 91-day-old battle keeps a current member's tag; raw and quarantined responses over 30 days are gone; no `member_snapshot` or battle holds a name (US3 AS 2, 3, 5, 9; FR-012, FR-014; SC-004)
- [x] T014 [P] [US3] Write `docs/runbooks/clan-sync.md`: the four checks and their windows, reading `sync_run`, an implausible member list, how leaves and the 90 days work, and the raw-data rule from plan.md ("kept only for replay and owner-made fixtures, read only by replay and the owner, deleted at 30 days"); link it from `docs/architecture/README.md`. Test first: none (docs); `pnpm lint` passes

**Checkpoint**: The 90-day promise is kept for clanmates.

---

## Phase 6: User Story 4 - Clanmates' battles are kept (Priority: P2)

**Goal**: Every current member's battle log every 2 hours, in jobs of at most 10, each battle stored once.

**Independent Test**: 23 synthetic members → 3 jobs; shared battles stored once (quickstart.md §1).

- [x] T015 [P] [US4] Add `normaliseMemberBattle(battle, memberTag)` to `api/src/battles/normalise.ts` (research R5: role `member`, crowns and result from the member's side) and `storeMemberBattleLog(db, key, ownerTag, memberTag, log, storedAt)` to `api/src/battles/store.ts` (owner in battle → F1's path; else the member path). Test first in `api/test/battles/normalise.test.ts` and `api/test/battles/store.test.ts`: a clanmate-vs-clanmate battle from both logs → one battle with F1's ID; the owner's battle from a clanmate's log equals F1's stored rows and is left unchanged; no name or clan field in any row (US4 AS 2, 3, 4; FR-011)
- [x] T016 [US4] Implement `api/src/ingest/member-battle-sync.ts` `runMemberBattleSync(env, message, deps)`: require `BATTLE_ID_KEY`, fetch each tag's log (skipping the owner), unchanged → skip, valid → store and keep raw, invalid → quarantine; one player's failure does not stop the rest, the run then fails; counts in `sync_run`; `member_battle_sync.possible_gap` without a tag. Test first: `api/test/ingest/member-battle-sync.test.ts`: three players with one 500 and one invalid log → the third's battles stored, one quarantined row, run failed; logs and the error contain no tag or name (US4 AS 4, 5; FR-010)
- [x] T017 [US4] Add `member-battle-sync` to `planJobs` (even hours, minute 15; current members except the owner, chunks of `MEMBER_BATTLE_JOB_SIZE = 10`, chunk _i_ delayed 120 × _i_ s), to `JobMessageSchema` (1–10 tags) and the union, and dispatch with `HC_MEMBER_BATTLE_SYNC_URL` in `api/src/jobs.ts`. Test first: 23 members besides the owner → 3 messages of 10, 10, 3 tags, never the owner, delays 0/120/240; a message with 11 tags is rejected; each job pings the member-battle check (US4 AS 1; FR-010, FR-016)
- [x] T018 [US4] Extend `api/src/ingest/replay.ts` per research R7: battle logs by tag (owner → F1 path, member → member path), `clan`, `members` (snapshots for existing `clan_member` rows only) and `currentriverrace`. Test first in `api/test/ingest/replay.test.ts`: replaying each kept raw response twice adds nothing; a quarantined member log becomes valid and is stored once; replaying an old member list never changes `left_at` and never re-creates a deleted member (FR-015; US3 AS 5)

**Checkpoint**: Clanmates' battles are kept.

---

## Phase 7: User Story 5 - Race history is kept (Priority: P3)

**Goal**: The race log daily, each finished race stored once; retention runs daily.

**Independent Test**: Sync the same race log twice and a later one adding a race (quickstart.md §1).

- [x] T019 [US5] Implement `api/src/ingest/race-log-sync.ts`: `normaliseRaceLog(log, clanTag)` → data-model.md `finished_race` (`finished_race.finished_at`, `finished_race.trophy_change`) and `finished_race_clan` rows (research R9, no participant data), stored with `ON CONFLICT DO NOTHING`; `runRaceLogSync(env, message, deps)` with `sync-run.ts`; replay of `riverracelog` in `api/src/ingest/replay.ts`. Test first: `api/test/ingest/race-log-sync.test.ts`: two races stored with five clans each; the same log again adds nothing; a log with one more race adds one; no participant tag or name in any table (US5 AS 1, 2, 3)
- [x] T020 [US5] Schedule `race-log-sync` daily at 11:45 UTC in `planJobs`, add it to `JobMessageSchema` and the union, dispatch it with `HC_RACE_LOG_SYNC_URL`, and move retention from `runBattleSync` (`api/src/ingest/battle-sync.ts`) to the end of `runRaceLogSync` (research R6). Test first: race-log-sync only at 11:45; a race-log run runs retention and a retention failure fails it with cause `retention`; a battle-sync run no longer runs retention (FR-009, FR-014, FR-016)

**Checkpoint**: All five stories complete.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T021 Add an F2 budget guard to `api/test/ingest/budget.test.ts` (research R11, SC-006): a day of ticks plans about 300 messages (301 at worst) for a 50-member clan, no consumer batch of staggered member jobs exceeds 10 API calls, each F2 run makes ≤ 2 calls except member jobs (≤ 10); add an architecture test that every F2 module reaches the API only through `client.ts` and the raw tables only through `raw-store.ts`/`replay.ts`; update the Cron row in `docs/architecture/README.md`; run quickstart.md §1 and confirm coverage and mutation bars

---

## Dependencies & Execution Order

- **Setup**: T001 ∥ T002.
- **Foundational**: T003 needs T001; T004 needs T002; T005 needs T003.
- **US1**: T006 needs T003, T004; T007 needs T005, T006; T008 needs T007.
- **US2**: T009 needs T003; T010 needs T005, T009; T011 needs T008, T010.
- **US3**: T012 needs T010; T013 needs T012; T014 any time after T012.
- **US4**: T015 needs T003; T016 needs T005, T015; T017 needs T011, T016; T018 needs T016, T010, T007.
- **US5**: T019 needs T005, T018; T020 needs T019, T013.
- **Polish**: T021 after all others.

### Parallel opportunities

T001 ∥ T002; T004 ∥ T003; T006 ∥ T009 ∥ T015 after the foundation; T014 at any time after T012.

## Parallel Example: User Story 1

```text
Agent A: T006 normaliseRace   (apps/api/src/ingest/river-race.ts)
Agent B: T009 planMembership  (apps/api/src/ingest/membership.ts)   # US2, independent file
then:    T007 job → T008 schedule and dispatch
```

## Implementation Strategy

1. MVP: T001–T008 (setup, foundation, US1). The race is tracked and monitored.
2. US2 (T009–T011), then US3 (T012–T014): membership and the 90-day promise, before any clanmate's battles are stored.
3. US4 (T015–T018): clanmates' battles. US5 (T019–T020): race history and daily retention.
4. T021: budget guard and quality bars.

Delivery: if the whole feature exceeds about 1,500 changed lines, one PR per user story in this order (setup and
foundation travel with US1, polish with US5).
