---
description: "Task list for F1 Battle sync"
---

# Tasks: Battle sync (F1)

**Input**: Design documents from `/specs/001-battle-sync/` (plan.md, spec.md, research.md, data-model.md, contracts/,
quickstart.md)

**Tests**: Required. CLAUDE.md says "Write the failing test first", so every task starts with its failing test(s) in
the same PR. Tests use recorded synthetic fixtures and the synthetic `BATTLE_ID_KEY`; nothing calls the real API.

**Organization**: One task = one `ready` issue = one branch = one PR (ideally < 300 changed lines). Each task lists the
spec acceptance scenarios (AS) it must make pass. Paths are relative to the repository root.

**Owner steps** (not tasks; see plan.md "Owner steps"): create the `BATTLE_ID_KEY` secret; set the Healthchecks
battle-sync check to period 15 min, grace 105 min.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task serves (US1–US4)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Configuration and fixtures every later task needs.

- [x] T001 [P] Add the `BATTLE_ID_KEY?: string` secret and a `JobMessage` union with `{ kind: "battle-sync"; scheduledTime: string; includeProfile: boolean }` (contracts/battle-sync-job.md) to `apps/api/src/env.ts`; add the synthetic binding `BATTLE_ID_KEY: "test-battle-id-key-not-a-secret"` to miniflare bindings in `apps/api/vitest.config.ts`; add `BATTLE_ID_KEY` to the Secrets row in `docs/architecture/README.md`. Test first: `apps/api/test/env.test.ts` asserts the test env exposes a non-empty synthetic key that is not a production-looking value
- [x] T002 [P] Add synthetic battle-log fixtures for sync tests, generated from `apps/api/test/fixtures/battlelog.json` by a committed script `apps/api/test/fixtures/build-sync-fixtures.ts` (all names `Test Player NNN`, all tags `#PQL…`, `iconUrls` removed to keep files small): `battlelog-overlap-a.json` (25 battles), `battlelog-overlap-b.json` (20 of A's battles + 5 new), `battlelog-2v2.json` (one 2v2 battle, owner plus teammate vs two opponents, also emitted from the opponent's point of view as `battlelog-2v2-opponent-view.json`), `battlelog-invalid.json` (one battle missing `battleTime`). Test first: `apps/api/test/fixtures/fixtures.test.ts` fails if any fixture contains a tag outside the synthetic `#PQL` range or a name not matching `Test Player`/`Test Clan` (FR-015, constitution VIII)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Storage, schema validation and raw-response handling used by every story.

**⚠️ CRITICAL**: No user-story task can start until this phase is complete.

- [x] T003 Add the six tables to `apps/api/src/db/schema.ts` exactly as data-model.md defines `battle` (all columns; `battle.mode_class` and `battle.result` CHECKs), `battle_player` (PK `(battle_id, role, position)`, `battle_player.role` CHECK, nullable `battle_player.tag`, no name/clan columns), `profile_snapshot` (unique `(player_tag, taken_at)`), `raw_response`, `quarantined_response` (`quarantined_response.status` CHECK, unique `(endpoint, sha256)`) and `sync_run` (`sync_run.outcome` CHECK), with the indexes listed there; generate `apps/api/migrations/0001_battle_sync.sql` with `pnpm --filter @elixir-edge/api db:generate`; add synthetic rows for `battle`, `battle_player` and `profile_snapshot` (no raw or quarantine rows) to `apps/api/seed/preview.sql`; update the Data model table in `docs/architecture/README.md`. Test first: `apps/api/test/db/schema.test.ts` asserts the tables exist after migrations, that `battle_player` has no `name`/`clan` columns, and that CHECK constraints reject invalid `mode_class`, `result`, `role` and `outcome` values; `apps/api/test/seed.test.ts` still passes
- [x] T004 [P] Extend `apps/api/src/ingest/schemas.ts` with the optional fields research.md R9 needs (`startingTrophies`, `trophyChange`, card `evolutionLevel`, `boatBattleWon`, player `currentPathOfLegendSeasonResult { leagueNumber, trophies, rank|null }`), and add `fetchBattleLog(tag)` / `fetchPlayer(tag)` to `apps/api/src/ingest/client.ts` returning `{ ok: true, data, raw, fetchedAt } | { ok: false, issues: {path, code}[], raw, fetchedAt }` (research.md R3); HTTP errors still throw `GameApiError`; the raw body is never attached to any `Error`. Test first in `apps/api/test/ingest/client.test.ts`: valid fixture → `ok: true` with the exact raw text; `battlelog-invalid.json` → `ok: false` with issues reduced to `{path, code}`; 429 backoff and 5 req/s spacing unchanged (FR-003, FR-004)
- [x] T005 Implement `apps/api/src/ingest/raw-store.ts`: `sha256Hex`, gzip/gunzip via `CompressionStream`/`DecompressionStream`, `keepRaw(db, {endpoint, tag, fetchedAt, raw})` that skips insertion when the body's hash equals the latest `raw_response` for that endpoint and tag (returns `"unchanged"`), stamps `raw_response.parser_version` with an exported `PARSER_VERSION = 1`, and `quarantine(db, …)` that stores `quarantined_response` rows per data-model.md (`quarantined_response.size_bytes` ≤ 1,048,576 uncompressed, `quarantined_response.issues` as `{path, code}` only, `quarantined_response.status = "pending"`) or returns `"too_large"` without storing. Test first: `apps/api/test/ingest/raw-store.test.ts` covers round-trip gzip, unchanged-body skip, 1 MB boundary (1,048,576 kept, 1,048,577 not), and duplicate identical failures stored once (FR-009, FR-018; US4 AS 1)

**Checkpoint**: Foundation ready.

---

## Phase 3: User Story 1 - Every battle I play is kept (Priority: P1) 🎯 MVP

**Goal**: Each battle in the owner's battle log is stored exactly once under a keyed battle ID, with only FR-007's fields.

**Independent Test**: Run the job against `battlelog-overlap-a.json` then `-b.json` and the 2v2 views; count distinct
battles and inspect stored columns (quickstart.md §1).

- [x] T006 [P] [US1] Implement `apps/api/src/battles/battle-id.ts` per contracts/battle-id.md: `battleTimeToIso`, `computeBattleId(key, battleTime, tags)` (HMAC-SHA-256, `v1|` message, normalised and sorted tags, lowercase hex for `battle.battle_id`), `importBattleIdKey(env)` throwing `MissingBattleIdKeyError` when `BATTLE_ID_KEY` is absent or empty. Test first: `apps/api/test/battles/battle-id.test.ts` with a test vector computed independently with Node `crypto.createHmac` and recorded as a literal; side-swap, tag order and letter-O variants give the same ID; plain SHA-256 and a different key give a different ID (US1 AS 4, 7, 11; FR-005, FR-016)
- [x] T007 [P] [US1] Implement `apps/api/src/battles/normalise.ts`: `normaliseBattle(validatedBattle, ownerTag)` → `{ battle, players }` rows following research.md R9 for `battle.mode_class`, `battle.result`, `battle.owner_crowns`/`battle.opponent_crowns`, `battle_player.role`/`battle_player.position`, `battle_player.starting_trophies`, `battle_player.trophy_change` and `battle_player.cards` (card JSON shape and `slot` from data-model.md). Never copies `name`, `clan`, or any field not in FR-007. Test first: `apps/api/test/battles/normalise.test.ts` table-tests each fixture battle type (pathOfLegend, trail Ladder, riverRacePvP, riverRaceDuel, boatBattle) for mode class and result, the 2v2 fixture for roles, and asserts the serialised output contains no fixture name or clan tag (US1 AS 7, 8)
- [x] T008 [US1] Implement `apps/api/src/battles/store.ts`: `storeBattles(db, rows[])` issuing one `DB.batch` of `INSERT … ON CONFLICT DO NOTHING` for `battle` then `battle_player` (data-model.md "Write rule"), returning `{ fetched, new }` from per-statement `meta.changes`. Test first: `apps/api/test/battles/store.test.ts`: 25 → 25 stored; same 25 again → 0 new and rows byte-identical; A then B → 30 distinct; 2v2 from owner view then opponent view → 1 battle; a battle whose non-owner `battle_player.tag` was set NULL is re-seen → not duplicated and tag stays NULL; two concurrent `storeBattles` calls with the same rows → one copy (US1 AS 1–4, 10; FR-006)
- [x] T009 [US1] Implement the battle-log path of `apps/api/src/ingest/battle-sync.ts`: `runBattleSync(env, message, deps)` follows contracts/battle-sync-job.md "Run lifecycle" steps 1–3 and 5 for the battle log: require the key (fail `missing_battle_id_key` before any write), insert/update `sync_run` (data-model.md `sync_run.outcome`, `sync_run.battles_fetched`, `sync_run.battles_new`, `sync_run.error_cause`), `fetchBattleLog` → unchanged skip / `keepRaw` + normalise + store / `quarantine` and fail with `validation` (or `quarantine_too_large`); emit the `battle_sync.run`, `battle_sync.possible_gap`, `battle_sync.quarantined` and `battle_sync.quarantine_too_large` logs; throw a `SyncError` carrying only `{ kind, status?, endpoint?, issueCount? }` on failure. Test first: `apps/api/test/ingest/battle-sync.test.ts` with the fixtures client: overlap A then B → 30 battles and correct `sync_run` counts; invalid log → no battles, one quarantined row, run `failed`, earlier battles untouched; all-new log logs `possible_gap`; missing key → failed with nothing written; captured console output and the thrown error never contain the synthetic key, the API key or a fixture name (US1 AS 1, 3, 5, 12; FR-013, FR-014)
- [x] T010 [US1] Implement `apps/api/src/ingest/retention.ts` (`runRetention(db, now)`, research.md R10: delete `raw_response`/`quarantined_response` older than 30 days by `fetched_at`; set non-owner `battle_player.tag` to NULL for battles with `battle.stored_at` older than 90 days; delete `sync_run` older than 90 days) and call it from `runBattleSync` after storing (failure → `retention` cause). Test first: `apps/api/test/ingest/retention.test.ts` with rows at 29/31 and 89/91 days: only the old raw/quarantine rows go; the 91-day battle keeps its owner tag, `battle_id`, cards, result and every other column, and holds no other tag; battles and snapshots built from deleted raw rows remain (US1 AS 9; US4 AS 2; FR-017; SC-005, SC-007)
- [x] T011 [US1] Implement quarantine retry in `apps/api/src/ingest/replay.ts`: `replayQuarantine(db, deps)` takes the oldest `pending` row (1 per run), gunzips and re-validates it with the current schema, stores via the same normalise/store path, copies it to `raw_response`, sets `quarantined_response.status = "replayed"` and `quarantined_response.replayed_at`; still invalid → left pending. Call it from `runBattleSync` after retention and log `battle_sync.replayed`. Test first: `apps/api/test/ingest/replay.test.ts` quarantines `battlelog-invalid.json`, swaps in a schema that accepts it, replays → its battles stored once each (including ones not in any current fixture log), second replay adds nothing (US1 AS 6; FR-010)

**Checkpoint**: Battles from the owner's log are stored once; the job can be called directly.

---

## Phase 4: User Story 2 - I'm told when sync stops (Priority: P1)

**Goal**: The cron drives the job, and every run sends a success or failure signal; failures reach Sentry without secrets.

**Independent Test**: Run the queue handler with a succeeding and a failing fixture client and observe the
Healthchecks and Sentry test doubles (quickstart.md §1).

- [x] T012 [US2] Wire the job into `apps/api/src/index.ts`: `scheduled()` sends one `battle-sync` message to `JOBS` with `includeProfile` true when the scheduled UTC minute is 0 or 30; `queue()` validates each message with Zod (unknown → log `queue.unknown_message` and ack), runs `runBattleSync` inside `withHealthcheck(env.HC_BATTLE_SYNC_URL, …)` (`apps/api/src/monitoring/healthchecks.ts`), on failure calls `Sentry.captureException` with the `SyncError`, and always acks (research.md R1). Test first: `apps/api/test/ingest/battle-sync-job.test.ts`: success → one GET to the check URL and no `/fail`; failure (403, 429 exhausted, invalid body, missing key) → one GET to `<url>/fail`, no success ping, one Sentry capture whose serialised event contains no synthetic key, API key, check URL or raw body; no URL → no fetch and the same `sync_run` outcome; ping failure does not change the outcome; `scheduled()` at minute 15 vs 30 sets `includeProfile` correctly (US2 AS 1, 2, 4; FR-011, FR-013)
- [x] T013 [P] [US2] Write `docs/runbooks/battle-sync.md`: Healthchecks configuration (period 15 min, grace 105 min, so a missing success alerts within 2 hours of the last one), what a `/fail` alert means and how to read `sync_run`, creating and storing `BATTLE_ID_KEY`, the key-loss recovery path (FR-019, not built in F1), handling a quarantined response (owner export, replace names and tags before it becomes a fixture), and the research.md R6 limit on replay; link it from `docs/architecture/README.md` and replace the Cron row there ("logs a tick only") with the battle-sync job description (US2 AS 3; FR-012; SC-003)

**Checkpoint**: Sync runs on schedule in production and is monitored.

---

## Phase 5: User Story 3 - My profile is tracked over time (Priority: P2)

**Goal**: An append-only profile snapshot every 30 minutes.

**Independent Test**: Run the profile sync twice at different times against `player.json`; two snapshots exist and the
first is unchanged (quickstart.md §1).

- [x] T014 [P] [US3] Implement `apps/api/src/ingest/profile.ts`: `normaliseProfile(validatedPlayer, fetchedAt)` → a `profile_snapshot` row per data-model.md (`profile_snapshot.taken_at` = fetch time, `profile_snapshot.pol_league_number`, `profile_snapshot.pol_trophies`, `profile_snapshot.pol_rank`, `profile_snapshot.current_deck` and `profile_snapshot.cards` JSON shapes; no name or clan) and `storeSnapshot(db, row)` with `ON CONFLICT DO NOTHING`. Test first: `apps/api/test/ingest/profile.test.ts`: snapshot holds trophies, best trophies, Path of Legends position, card levels and current deck from `player.json`; a second snapshot at a later time is appended and the first row is unchanged; storing the same `taken_at` twice keeps one row (US3 AS 1, 2; FR-008)
- [x] T015 [US3] Add the profile path to `runBattleSync` in `apps/api/src/ingest/battle-sync.ts`: when `includeProfile`, `fetchPlayer` → valid: `storeSnapshot` on every fetch (FR-008, SC-004: one snapshot per 30 minutes, even when the profile is unchanged) + `keepRaw`, which skips an identical raw body / invalid: quarantine, setting `sync_run.profile_stored`; whatever validated is stored even if the other fetch fails, and the run then counts as failed (spec edge case). Test first in `apps/api/test/ingest/battle-sync.test.ts`: `includeProfile: false` makes one API call, `true` makes two; profile OK + battle log 500 → snapshot stored, run failed; battle log OK + invalid profile → battles stored, profile quarantined, run failed (US3 AS 1; FR-002)

**Checkpoint**: Profile history accumulates alongside battles.

---

## Phase 6: User Story 4 - A parsing bug can be repaired from raw data (Priority: P3)

**Goal**: Raw responses kept 30 days can rebuild stored data; nothing but replay (and the owner's export) can read them.

**Independent Test**: Bump `PARSER_VERSION`, replay kept raw responses, check no duplicates; architecture test proves no
other reader; owner export writes one file outside the repository (quickstart.md §1).

- [x] T016 [US4] Add raw re-parse to `apps/api/src/ingest/replay.ts`: `replayRaw(db, deps)` picks up to 2 `raw_response` rows with `raw_response.parser_version` < `PARSER_VERSION`, gunzips, re-validates and re-runs the battle or profile store path, then stamps the current version; call it from `runBattleSync` after quarantine retry. Test first in `apps/api/test/ingest/replay.test.ts`: after a run stores data, its raw row exists with `fetched_at`; with `PARSER_VERSION` raised in the test, replay produces no new battles or snapshots and stamps the version; a raw row whose battles were deleted in the test is rebuilt to the same rows (US4 AS 1, 3; FR-009, FR-010)
- [x] T017 [P] [US4] Add `apps/api/test/architecture/raw-access.test.ts`: fails if any file under `apps/api/src/` other than `ingest/raw-store.ts`, `ingest/replay.ts` and `db/schema.ts` mentions `raw_response`, `quarantined_response`, `rawResponse` or `quarantinedResponse`; if any Hono route module imports them; if `apps/api/seed/preview.sql` or any file in `apps/api/test/fixtures/` inserts into them; and asserts `scrubEvent` output for an error carrying a body-like string contains no fixture name or tag (US4 AS 4, 6; FR-009, FR-018)
- [x] T018 [P] [US4] Implement the owner-only export CLI `apps/api/scripts/quarantine-export.ts` per contracts/quarantine-export.md (`list` shows metadata only; `export <id> --out <path>` runs `wrangler d1 execute elixir-edge --remote --json`, gunzips and writes `{ endpoint, tag, fetchedAt, issues, body }`; refuses with exit 2 when `--out` is missing or inside the repository; prints the redaction reminder) and add `quarantine:list` / `quarantine:export` scripts to `apps/api/package.json` (no new dependency). Test first: `apps/api/scripts/quarantine-export.test.ts` with an injected command runner: in-repo `--out` refused, a single row exported unparsed with its metadata, `list` output contains no tag or body (US4 AS 5)

**Checkpoint**: All four stories complete.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [x] T019 Add a free-tier budget guard `apps/api/test/ingest/budget.test.ts` (SC-006, research.md R8): one `runBattleSync` makes ≤ 2 game API calls and ≤ 1 Healthchecks request, `scheduled()` sends exactly one queue message per tick, and a 25-new-battle run writes ≤ 25 `battle` + 100 `battle_player` + 1 `raw_response` + 1 `sync_run` rows; then run quickstart.md §1 commands, confirm `src/ingest/**` coverage ≥ 80% and `src/battles/**` mutation score ≥ 70%, and add any missing tests

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (T001, T002)**: none; run in parallel.
- **Foundational**: T003 needs T001; T004 needs T002; T005 needs T003.
- **US1**: T006 needs T001; T007 needs T004; T008 needs T003, T006, T007; T009 needs T004, T005, T008; T010 and
  T011 need T009 (T011 after T010, both edit `battle-sync.ts`).
- **US2**: T012 needs T009; T013 has no code dependency.
- **US3**: T014 needs T003, T004; T015 needs T009, T014.
- **US4**: T016 needs T011 and T015; T017 needs T005; T018 needs T003.
- **Polish**: T019 after all others.

### User story dependencies

- US1 is the MVP and the base for the job; US2 needs US1's job; US3 and US4 extend the same job and can proceed in
  parallel with US2 once T009 is merged.

### Parallel opportunities

- T001 ∥ T002; T004 ∥ T003; T006 ∥ T007 (after their prerequisites); T013 at any time; T014 ∥ US1 tasks after T004;
  T017 ∥ T018 after T005.

## Parallel Example: User Story 1

```text
Agent A: T006 battle ID   (apps/api/src/battles/battle-id.ts)
Agent B: T007 normalise   (apps/api/src/battles/normalise.ts)
then:    T008 store → T009 job → T010 retention → T011 quarantine retry
```

## Implementation Strategy

### MVP first

1. T001–T005, then T006–T011 (US1), then T012 (US2) so the job runs on the cron and is monitored.
2. **Stop and validate**: quickstart.md §2 locally, then the owner steps and §3 in production. US1 + US2 together are
   the issue #37 acceptance criteria.

### Incremental delivery

3. US3 (T014–T015): profile snapshots.
4. US4 (T016–T018): raw re-parse, access guard, owner export.
5. T019: budget guard and quality bars.
