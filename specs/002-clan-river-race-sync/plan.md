# Implementation Plan: Clan and river race sync (F2)

**Branch**: `claude/fervent-hawking-vdvhlf` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-clan-river-race-sync/spec.md` (issue #61)

## Summary

The existing 15-minute cron gains a scheduler, `planJobs`, that turns each tick into queue messages. It sends
`clan-sync` every 30 minutes and `river-race-sync` every 15 minutes on war days or hourly otherwise, decided from the
latest stored race snapshot. Every 2 hours it sends `member-battle-sync`, one message per 10 current members, staggered
so that each consumer invocation stays under 50 outbound calls. Once a day it sends `race-log-sync`, which also runs
retention.
Each job fetches through the single game API client and validates with Zod. It keeps raw responses for 30 days with
F1's hash de-duplication, quarantines invalid ones, and appends snapshots or stores battles and races once each on
natural keys. Each run is recorded in `sync_run`, pings its own health check and reports failures to Sentry with causes
only. Membership drives the 90-day promise: a member is marked as left by the first accepted list without them (an
empty or halved list is refused), and the daily retention then deletes a departed member's records 90 days later. Their
battles go too, unless the owner, a current member or a recent former member also played in them; then only the
departed member's tag is removed. Clanmates' battles reuse F1's keyed battle ID and storage, with a new `member` role
for battles the owner did not play. No screen or route is added.

## Technical Context

**Language/Version**: TypeScript 6 (strict, no `any`), Node ≥ 22 for tooling

**Primary Dependencies**: Existing only: Hono, Zod 4, Drizzle ORM / Drizzle Kit, `@sentry/cloudflare`, Web Crypto.
**No new dependency.**

**Storage**: Cloudflare D1 (`DB`). New tables: `clan_snapshot`, `clan_member`, `member_snapshot`, `race_snapshot`,
`race_clan`, `race_participant`, `finished_race` and `finished_race_clan`. F1's `battle_player`, `raw_response` and
`quarantined_response` get new CHECK values (the tables are rebuilt), and `sync_run` gets new count columns. All of it is
in one Drizzle-generated migration, `0002_clan_river_race_sync.sql` ([data-model.md](./data-model.md)).

**Testing**: Vitest in workerd with migrations applied per file; recorded synthetic fixtures in
`apps/api/test/fixtures/` (new: `members.json`, `currentriverrace-training.json`, `riverracelog.json`, member battle
logs) plus helpers that derive variants (sizes, leaves, lastSeen) in code with synthetic tags; Stryker on
`src/battles/**` (mutation ≥ 70%); coverage ≥ 80% on `src/ingest/**`. Never the real API.

**Target Platform**: Cloudflare Workers Free: existing cron `*/15 * * * *` → queue `elixir-edge-jobs` (consumer
`max_batch_size` 10) → consumer in the same Worker

**Project Type**: Web service (modular monolith, `apps/api`); background jobs only

**Performance Goals**: Each job finishes in one queue invocation with ≤ 10 game API calls (member battles) or ≤ 2
(others); retention runs once a day

**Constraints**: Workers Free: 10 ms CPU and 50 outbound calls per invocation, 10,000 queue operations a day. D1 Free:
100,000 rows written and 5,000,000 rows read a day, 500 MB per database. Under 5 req/s with 429 backoff. F1 and F2
together must stay under 50% of every daily limit (SC-006). No secrets, bodies, names or tags in logs or Sentry.

**Scale/Scope**: One clan of up to 50 members; ≈ 800 extra API calls a day; ≈ 7,500 rows written a day (research R11)

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| Principle                            | How the plan complies                                                                                                                                                            | Status               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| I. Non-commercial                    | No user-facing change                                                                                                                                                            | Pass                 |
| II. No trademarks in branding        | No name, manifest or title change                                                                                                                                                | Pass                 |
| III. Single, rate-limited client     | Four new `fetch*` methods in `src/ingest/client.ts`, which keeps its throttle (≤ 4 req/s), timeout and 429 backoff; called only from queue jobs                                  | Pass                 |
| IV. Validate before storing          | Zod on every response before any row; invalid → `quarantined_response` only; replay re-validates                                                                                 | Pass                 |
| V. Battles stored once               | Clanmates' battles use F1's keyed ID and `ON CONFLICT DO NOTHING`; a battle with the owner is normalised exactly as F1 does                                                      | Pass                 |
| VI. Honest statistics                | No statistic displayed                                                                                                                                                           | N/A                  |
| VII. Explainable advice / AI         | None                                                                                                                                                                             | N/A                  |
| VIII. No secrets, synthetic fixtures | Three new Healthchecks secrets, created by the owner; their names only in `env.ts` and docs; all fixtures synthetic (`fixtures.test.ts`)                                         | Pass                 |
| IX. Tier-3 files off-limits          | No tier-3 edits: the cron and queue already exist; secrets are not declared in `wrangler.jsonc`                                                                                  | Pass                 |
| X. Authenticated, fail closed        | No route added                                                                                                                                                                   | Pass                 |
| XI. Free-tier first                  | Budget in research R11 under 50% of every daily limit. Retention moves to daily to keep rows read low (R6). Member jobs are staggered to stay under 50 calls per invocation (R3) | Pass (no ADR needed) |
| XII. Non-member retention            | Departed members' data deleted 90 days after they leave; implausible lists refused; never-members keep F1's 90-day rule; raw data gone at 30 days (below)                        | Pass                 |

**Tier of the work** (factory/policy.yml): tier 2 (`src/ingest/**`, `src/battles/**`, `migrations/**`, `specs/**`);
docs tier 0.

### Raw and quarantined responses and the 90-day promise (spec "Notes for the plan")

Raw and quarantined responses are kept **only for replay and owner-made fixtures**. They are read **only by the replay
job and the owner**: the owner's export script, with names and tags replaced before a fixture is made. They are
**deleted 30 days after they were fetched** (FR-015, research R7). The 90-day promise covers the stored records the app
reads (member, snapshots, race participation, battles). It is not a period that raw data may be kept for: raw data
about a player is gone 30 days after it was fetched, so it never outlives the 90 days after they leave. The F1
architecture test, extended to the new modules, fails if anything else reads either table. The data-retention section
of the runbook says the same.

## Project Structure

### Documentation (this feature)

```text
specs/002-clan-river-race-sync/
├── spec.md
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R11
├── data-model.md        # Phase 1: tables, F1 changes, retention
├── quickstart.md        # Phase 1: validation guide
├── contracts/
│   └── sync-jobs.md     # queue messages, run lifecycle, signals, logs
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0002_clan_river_race_sync.sql   # generated from src/db/schema.ts
├── seed/preview.sql                           # + synthetic clan, member, race rows
├── src/
│   ├── env.ts                                 # + HC_* secrets, F2 message types
│   ├── jobs.ts                                # planJobs (R1–R3), dispatch by kind and health check
│   ├── db/schema.ts                           # + 8 tables, F1 CHECK changes
│   ├── battles/
│   │   ├── normalise.ts                       # + normaliseMemberBattle (role member)
│   │   └── store.ts                           # + storeMemberBattleLog
│   └── ingest/
│       ├── client.ts                          # + fetchClan, fetchClanMembers, fetchCurrentRiverRace, fetchRiverRaceLog
│       ├── schemas.ts                         # + members, race log; race fields
│       ├── fixtures.ts                        # + routes for preview
│       ├── raw-store.ts                       # + endpoints
│       ├── sync-run.ts                        # shared run lifecycle for F2 jobs
│       ├── river-race-sync.ts                 # US1
│       ├── clan-sync.ts, membership.ts        # US2 (+ leaves for US3)
│       ├── retention.ts                       # US3 rules, daily
│       ├── member-battle-sync.ts              # US4
│       ├── race-log-sync.ts                   # US5 (+ retention call)
│       └── replay.ts                          # + new endpoints
└── test/ (fixtures, support/f2.ts, ingest/*.test.ts, battles/*.test.ts)
docs/architecture/README.md                    # tables, cron, secrets (HC_*)
docs/runbooks/clan-sync.md                     # checks, alerts, implausible lists, retention, raw data
```

**Structure Decision**: Extend the existing `apps/api` Worker. Every new module that touches personal data sits in
`src/ingest/` or `src/battles/` (tier 2). Member battle normalisation sits in `src/battles/`, which Stryker already
mutation-tests. No new app, package, binding or cron.

## Owner steps (outside the repository; not agent tasks)

1. Healthchecks.io: create `river-race-sync` (period 1 h, grace 1 h), `race-log-sync` (period 1 day, grace 1 day) and
   `member-battle-sync` (period 2 h, grace 2 h); set the existing `clan-sync` to period 30 min, grace 30 min (FR-016).
2. `wrangler secret put HC_RIVER_RACE_SYNC_URL`, `HC_RACE_LOG_SYNC_URL`, `HC_MEMBER_BATTLE_SYNC_URL`.
3. After deploy: quickstart §3 (CPU check, induced failure, database size).
4. Optional tier-3 tidy-up: the `wrangler.jsonc` cron comment "Only logs for now" is stale.

## Post-design Constitution Check

Re-checked after research, data model and contracts: no new violations. The design moves one F1 behaviour: retention
now runs daily from `race-log-sync`, not on every battle sync (research R6). This is to stay inside D1's daily rows-read
limit, and it is still within the spec's 90-day and 91-day bounds. Raw storage is the main capacity risk (research R7),
so the run logs bytes kept and the runbook sets a 300 MB watch level.

## Complexity Tracking

No constitution violations to justify.
