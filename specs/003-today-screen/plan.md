# Implementation Plan: Today screen (F3)

**Branch**: `claude/gifted-noether-icw7nq` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-today-screen/spec.md` (issue #98)

## Summary

One new route, `GET /api/today`, reads D1 and returns seven independent panels; the web app shows them on its only
screen, above the system status. All rules (UK day, war day end, race position, trophy change, nemesis, rank movement,
out-of-date marks) are pure functions run in the Worker, so the browser only formats. Three small jobs collect what
nothing collects yet: the UK clan ranking (hourly), the card list (daily) and the newest blog headline (every 6
hours). They use F2's scheduler, run lifecycle, health checks, quarantine and replay. The nemesis calculation lives in
`src/deck-doctor/`, so F4 uses the same one.

## Technical Context

**Language/Version**: TypeScript 6 (strict, no `any`), Node ≥ 22 for tooling

**Primary Dependencies**: Existing only: Hono, Zod 4, Drizzle Kit, React 19, Tailwind 4. **No new dependency.**

**Storage**: Cloudflare D1. New tables `clan_ranking`, `card`, `headline`; the `endpoint` CHECK of `raw_response` and
`quarantined_response` gains two values (tables rebuilt) ([data-model.md](./data-model.md)).

**Testing**: Vitest in workerd (API), Vitest with jsdom (web), Playwright with axe (e2e), Stryker on the pure modules.
Synthetic fixtures only; never the real API or blog.

**Target Platform**: Cloudflare Workers Free; mobile browsers from 360 px wide

**Project Type**: Web application (`apps/api` + `apps/web`)

**Performance Goals**: Screen loaded in under 2 seconds on a mid-range phone (SC-001): one API call, panels read in
parallel, no chart library

**Constraints**: 10 ms CPU and 50 outbound calls per invocation; under 50% of every free daily limit (SC-009, research
R10); no player name or tag in the response (FR-002)

**Scale/Scope**: One owner, a handful of viewers; about 25 more game API calls and 4 blog reads a day

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| Principle                            | How the plan complies                                                                                                                             | Status               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| I. Non-commercial                    | The notice stays in `Layout`, outside every loading and error state (FR-022)                                                                      | Pass                 |
| II. No trademarks in branding        | Title and manifest unchanged                                                                                                                      | Pass                 |
| III. Single, rate-limited client     | Two new fetches in `src/ingest/client.ts`, called only from jobs. The blog is not the game API; it has its own job-only reader (spec Assumptions) | Pass                 |
| IV. Validate before storing          | Zod on both API responses, quarantine on failure, replay re-validates; each headline passes a strict schema before it is stored                   | Pass                 |
| V. Battles stored once               | Battles are read, never written                                                                                                                   | Pass                 |
| VI. Honest statistics                | Record, nemesis and overall rate each carry their number of battles; nemesis needs 6                                                              | Pass                 |
| VII. Explainable advice / AI         | Fixed rules, no AI text                                                                                                                           | Pass                 |
| VIII. No secrets, synthetic fixtures | Three `HC_*` secrets named only; fixtures synthetic                                                                                               | Pass                 |
| IX. Tier-3 files                     | None edited: cron, queue and secrets need no `wrangler.jsonc` change                                                                              | Pass                 |
| X. Authenticated, fail closed        | `/api/today` sits behind the existing Access middleware; tested without a token                                                                   | Pass                 |
| XI. Free-tier first                  | Research R10: all under 50%. Owner queries start from the owner's rows, not from every battle                                                     | Pass (no ADR needed) |
| XII. Non-member retention            | Nothing about non-members is stored outside raw responses (30 days)                                                                               | Pass                 |

**Tier of the work** (factory/policy.yml): tier 2.

## Project Structure

### Documentation (this feature)

```text
specs/003-today-screen/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/today-api.md     # GET /api/today
├── contracts/sync-jobs.md     # the three new jobs
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0003_today_screen.sql
├── openapi.json                 # generated from the Zod contract
├── scripts/openapi.ts
├── seed/preview.sql             # + rows for the new tables
└── src/
    ├── env.ts, jobs.ts, index.ts
    ├── db/schema.ts
    ├── deck-doctor/loss-rates.ts   # nemesis; shared with F4
    ├── today/
    │   ├── contract.ts             # Zod response schema
    │   ├── uk-time.ts, freshness.ts, war-day.ts, race-position.ts, since-midnight.ts   # pure
    │   ├── load.ts                 # D1 reads, one loader per panel
    │   └── routes.ts
    ├── news/blog.ts, headlines.ts  # bounded page read; parse and validate
    └── ingest/clan-ranking-sync.ts, card-list-sync.ts, news-sync.ts (+ client, schemas, replay, retention)
apps/web/src/
├── App.tsx
├── lib/format.ts, use-today.ts
└── components/today/*.tsx
e2e/today.spec.ts
docs/architecture/, docs/runbooks/today-screen.md
```

**Structure Decision**: Extend both existing apps. Pure rules are separate from D1 reads, so Stryker can test them in
plain Node.

## Owner steps (outside the repository; not agent tasks)

1. Healthchecks.io: create `clan-ranking-sync` (period 1 h, grace 1 h), `card-list-sync` (1 day, 1 day) and `news-sync`
   (6 h, 66 h).
2. `wrangler secret put HC_CLAN_RANKING_SYNC_URL`, `HC_CARD_LIST_SYNC_URL`, `HC_NEWS_SYNC_URL`.
3. Before merging, check the D1 size: migration 0003 copies the raw tables (research R9).
4. Decide the open question in research R4 (does `fame` rise during a war day?).

## Post-design Constitution Check

Re-checked after research, data model and contracts: no violations. No Complexity Tracking entry is needed.
