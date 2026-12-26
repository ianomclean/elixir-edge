# Implementation Plan: Deck doctor (F4)

**Branch**: `claude/focused-allen-s66td8` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-deck-doctor/spec.md` (issue #100)

## Summary

A Deck doctor screen over the owner's stored battles. One D1 query returns every battle as a compact record; pure
functions in `src/deck-doctor/` do all the counting, judging and wording, so mutation tests cover them. A claim's
evidence list is made by the same filter that counted the claim, so the two can't disagree. Three read-only routes serve
an overview, one deck and the battles behind a claim. A daily job samples top players' decks and keeps only a deck count
and average elixir per win condition. F3's card list gains the elixir cost. Card roles are a list in the repository.

## Technical Context

**Language/Version**: TypeScript 6 (strict, no `any`), Node ≥ 22 for tooling

**Primary Dependencies**: Existing only: Hono, Zod 4, Drizzle Kit, React 19, Tailwind 4. **No new dependency.**

**Storage**: Cloudflare D1. New tables `top_deck_sample` and `top_deck_win_condition`; new column `card.elixir_cost`; the
`endpoint` CHECK of the two raw tables gains two values ([data-model.md](./data-model.md)). No claim is stored.

**Testing**: Vitest in workerd (API), Vitest in Node for the pure modules (Stryker), jsdom (web), Playwright with axe.
Synthetic fixtures only.

**Target Platform**: Cloudflare Workers Free; mobile browsers from 360 px wide

**Project Type**: Web application (`apps/api` + `apps/web`)

**Performance Goals**: Under 2 seconds on a mid-range phone with 5,000 battles stored (SC-005)

**Constraints**: 10 ms CPU and 50 outbound calls per invocation; under 50% of every free daily limit (SC-009, research R1,
R9); no player's name or tag in a response (FR-026)

**Scale/Scope**: One owner, a handful of viewers; about 152 more game API calls a day

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| Principle                            | How the plan complies                                                                               | Status               |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- | -------------------- |
| I. Non-commercial                    | The notice stays in `Layout`, outside every state (FR-028)                                          | Pass                 |
| II. No trademarks in branding        | Page title "Deck doctor · Elixir Edge"; manifest unchanged                                          | Pass                 |
| III. Single, rate-limited client     | Rankings and logs are fetched through `src/ingest/client.ts`, from jobs only, at most 10 calls each | Pass                 |
| IV. Validate before storing          | Zod on every response; invalid ones are quarantined; the role list and responses are strict         | Pass                 |
| V. Battles stored once               | Battles are only read. Top players' battles are never stored as battles                             | Pass                 |
| VI. Honest statistics                | Minimums live in one module; a claim below its minimum has no field to be sent in                   | Pass                 |
| VII. Explainable advice / AI         | Fixed templates; no AI                                                                              | Pass                 |
| VIII. No secrets, synthetic fixtures | One `HC_*` secret, named only; fixtures synthetic                                                   | Pass                 |
| IX. Tier-3 files                     | None edited: cron and queue need no `wrangler.jsonc` change                                         | Pass                 |
| X. Authenticated, fail closed        | All routes sit behind the existing Access middleware; tested without a token                        | Pass                 |
| XI. Free-tier first                  | Research R1 and R9: all under 50%                                                                   | Pass (no ADR needed) |
| XII. Non-member retention            | Sampled tags are only in raw responses (30 days) and queue messages (under an hour)                 | Pass                 |

**Tier of the work** (factory/policy.yml): tier 2.

## Project Structure

### Documentation (this feature)

```text
specs/004-deck-doctor/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/deck-doctor-api.md   # the three routes and the claim names
├── contracts/top-deck-job.md      # the sampling job
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0004_deck_doctor.sql
└── src/
    ├── deck-doctor/
    │   ├── samples.ts, records.ts, decks.ts, loss-rates.ts, archetypes.ts   # pure
    │   ├── card-roles.ts, coverage.ts, elixir.ts, levels.ts, time-pattern.ts # pure
    │   ├── claims.ts, swap.ts, suggestions.ts, top-decks.ts                  # pure
    │   ├── contract.ts             # Zod response schemas
    │   ├── load.ts, evidence.ts    # D1 reads
    │   └── routes.ts
    └── ingest/top-deck-sample.ts (+ card-list-sync, client, replay)
apps/web/src/
├── App.tsx                         # picks the screen from the path
├── lib/use-api.ts, deck-doctor.ts
└── components/deck-doctor/*.tsx
e2e/deck-doctor.spec.ts
docs/architecture/, docs/runbooks/deck-doctor.md
```

**Structure Decision**: Extend both apps. Rules are pure and separate from D1 reads, as in F3.

## Owner steps (outside the repository; not agent tasks)

1. Review `apps/api/src/deck-doctor/card-roles.ts`: the owner approves the list (FR-014).
2. Healthchecks.io: create `top-deck-sample` (period 1 day, grace 1 day), then `wrangler secret put HC_TOP_DECK_SAMPLE_URL`.
3. Before merging, check the D1 size: migration 0004 copies the raw tables (research R8).
4. After the first `card-list-sync`: list the cards missing from the role list (quickstart §3).

## Post-design Constitution Check

Re-checked after research, data model and contracts: no violations. No Complexity Tracking entry is needed.
