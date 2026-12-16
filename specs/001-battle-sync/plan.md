# Implementation Plan: Battle sync (F1)

**Branch**: `001-battle-sync` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-battle-sync/spec.md` (issue #37)

## Summary

Every 15 minutes the existing cron enqueues one `battle-sync` job. The queue consumer fetches the owner's battle log
(and, on every second run, the player profile) through the single game API client, validates each response with Zod,
keeps the raw response (gzip, de-duplicated by content hash) for 30 days, and stores each battle once under a keyed
battle ID: HMAC-SHA-256 of the battle time plus all players' tags sorted, keyed with the Worker secret
`BATTLE_ID_KEY`. Inserts are `ON CONFLICT DO NOTHING`, so overlapping logs, concurrent runs and replays never
duplicate. Responses that fail validation are quarantined (≤ 1 MB, 30 days) and retried after each deploy. Each run is
recorded in `sync_run`, runs retention (30-day raw/quarantine delete, 90-day deletion of other players' tags), and pings
the battle-sync health check (success or `/fail`); failures go to Sentry with causes only. No screen or API route is
added.

## Technical Context

**Language/Version**: TypeScript 6 (strict, no `any`), Node ≥ 22 for tooling

**Primary Dependencies**: Existing only: Hono, Zod 4, Drizzle ORM / Drizzle Kit, `@sentry/cloudflare`. Web Crypto
(`crypto.subtle` HMAC and SHA-256) and `CompressionStream`/`DecompressionStream` are Workers built-ins. **No new
dependency.**

**Storage**: Cloudflare D1 (`DB`), new tables `battle`, `battle_player`, `profile_snapshot`, `raw_response`,
`quarantined_response`, `sync_run` (see [data-model.md](./data-model.md)); one Drizzle-generated SQL migration

**Testing**: Vitest in workerd (`@cloudflare/vitest-plugin`) with migrations applied per test file; recorded synthetic
fixtures in `apps/api/test/fixtures/`; Stryker on `src/battles/**` (mutation ≥ 70%); coverage ≥ 80% on `src/ingest/**`

**Target Platform**: Cloudflare Workers Free: Cron Trigger `*/15 * * * *` (already configured) → Queue
`elixir-edge-jobs` → consumer in the same Worker

**Project Type**: Web service (modular monolith, `apps/api`); background job only

**Performance Goals**: One run finishes within one queue invocation; ≤ 2 game API calls per run

**Constraints**: Workers Free 10 ms CPU per invocation (see research R7); 50 subrequests per run; under 5 req/s;
D1 free 500 MB per database and 100k rows written/day; < 50% of any free-tier daily limit (SC-006); no secrets or raw
bodies in logs or Sentry

**Scale/Scope**: One player; ~96 battle-log and ~48 profile fetches/day (~144 API calls); tens of battles/day;
≈ 300 queue operations/day; raw storage ≲ 100 MB worst case after gzip and de-duplication (research R4)

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| Principle                            | How the plan complies                                                                                                                                                                                         | Status                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| I. Non-commercial                    | No user-facing change                                                                                                                                                                                         | Pass                                       |
| II. No trademarks in branding        | No name, manifest or page title change                                                                                                                                                                        | Pass                                       |
| III. Single, rate-limited client     | All fetches via `src/ingest/client.ts` (`gameApiFromEnv`), from the queue consumer only; the client gains a raw-body variant, keeps its 250 ms throttle and 429 backoff                                       | Pass                                       |
| IV. Validate before storing          | Zod validation before any battle/snapshot row; invalid responses go only to `quarantined_response` (≤ 1 MB, 30 days), read only by the replay path and the owner's export script                              | Pass (uses the 1.1.0 exception as written) |
| V. Battles stored once               | Keyed battle ID is the primary key; `INSERT … ON CONFLICT DO NOTHING`; raw kept 30 days. ID covers all four tags in 2v2, which agrees with "both player tags" for 1v1 (spec Assumptions)                      | Pass                                       |
| VI. Honest statistics                | No statistic displayed                                                                                                                                                                                        | N/A                                        |
| VII. Explainable advice / AI         | None                                                                                                                                                                                                          | N/A                                        |
| VIII. No secrets, synthetic fixtures | `BATTLE_ID_KEY` only as a Wrangler secret, synthetic key in tests (`vitest.config.ts` miniflare binding); new fixtures derived with synthetic tags/names; a test asserts the key never appears in logs/errors | Pass                                       |
| IX. Tier-3 files off-limits          | No tier-3 edits. `wrangler.jsonc` needs no change (cron and queue exist; secrets are not declared there). The stale "Only logs for now" cron comment is left for the owner (Owner steps)                      | Pass                                       |
| X. Authenticated, fail closed        | No route added; quarantine export uses the owner's own Wrangler login, not the app                                                                                                                            | Pass                                       |
| XI. Free-tier first                  | Budget in research R7/R8: all limits < 50%                                                                                                                                                                    | Pass (no ADR needed)                       |
| XII. Non-member retention            | Other players' tags deleted 90 days after the battle is stored; names never stored                                                                                                                            | Pass                                       |

**Tier of the work** (factory/policy.yml): tier 2 throughout (`apps/api/src/ingest/**`, `src/battles/**`,
`migrations/**`, `specs/**`); docs-only tasks tier 0.

## Project Structure

### Documentation (this feature)

```text
specs/001-battle-sync/
├── spec.md
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R10
├── data-model.md        # Phase 1: tables, rules, retention
├── quickstart.md        # Phase 1: validation guide
├── contracts/
│   ├── battle-sync-job.md       # queue message, run lifecycle, signals, logs
│   ├── battle-id.md             # keyed battle ID algorithm and test vectors
│   └── quarantine-export.md     # owner-only export CLI
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0001_battle_sync.sql        # generated by drizzle-kit from src/db/schema.ts
├── seed/preview.sql                       # + synthetic battle / snapshot rows
├── scripts/quarantine-export.ts           # owner-only export (contracts/quarantine-export.md)
├── src/
│   ├── env.ts                             # + BATTLE_ID_KEY, JobMessage union
│   ├── index.ts                           # scheduled → enqueue; queue → dispatch
│   ├── db/schema.ts                       # + six tables
│   ├── battles/                           # tier 2, mutation-tested
│   │   ├── battle-id.ts                   # HMAC battle ID
│   │   ├── normalise.ts                   # validated battle → rows (roles, mode class, result, cards)
│   │   └── store.ts                       # idempotent insert, returns new count
│   └── ingest/
│       ├── client.ts                      # + fetch variants returning raw body + validation result
│       ├── schemas.ts                     # + fields FR-007/FR-008 need
│       ├── raw-store.ts                   # gzip, sha-256, keep raw / quarantine (≤ 1 MB)
│       ├── profile.ts                     # snapshot normalise + store
│       ├── replay.ts                      # quarantined + raw replay
│       ├── retention.ts                   # 30-day and 90-day clean-up
│       └── battle-sync.ts                 # the job: orchestrates one run, records sync_run
└── test/
    ├── fixtures/                          # + battlelog-overlap-{a,b}.json, battlelog-2v2.json, battlelog-invalid.json
    ├── battles/*.test.ts
    └── ingest/*.test.ts
docs/architecture/README.md                # data model, jobs, secrets (BATTLE_ID_KEY)
docs/runbooks/battle-sync.md               # alert response, key loss, quarantine export
```

**Structure Decision**: Extend the existing `apps/api` Worker. Pure battle logic lives in `src/battles/` (tier 2,
covered by the Stryker config that already mutates `src/battles/**`); I/O and job orchestration live in `src/ingest/`
(coverage ≥ 80%). No new app, package or binding.

## Owner steps (outside the repository; not agent tasks)

1. Before the job is switched on: `wrangler secret put BATTLE_ID_KEY` with 32 random bytes (hex), and keep a copy in
   the password manager (spec Assumptions, FR-019).
2. In Healthchecks.io, set the battle-sync check to period 15 min, grace 105 min, so a missing success alerts
   ≤ 2 h after the last one (FR-012, SC-003); `HC_BATTLE_SYNC_URL` already exists as a secret.
3. Optional tier-3 tidy-up: the `wrangler.jsonc` cron comment "Only logs for now" becomes stale; change it or ask for
   an issue.

## Post-design Constitution Check

Re-evaluated after research, data model and contracts: no new violations. The quarantine table is separate from every
table the app reads, and an architecture test (task list) fails if any module other than `raw-store.ts`/`replay.ts`
references `raw_response` or `quarantined_response`. Free-tier budget stays below 50% (research R7, R8).

## Complexity Tracking

No constitution violations to justify.
