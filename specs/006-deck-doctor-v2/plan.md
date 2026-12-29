# Implementation Plan: Deck doctor v2 and Today redesign (F4b)

**Branch**: `claude/sharp-davinci-r8rzwx` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-deck-doctor-v2/spec.md` (issue #153)

## Summary

Two new read-only routes, `/api/deck-doctor/ladder` and `/api/deck-doctor/war`, replace F4's overview and one-deck routes. As in
F4, one D1 query returns every battle as a compact record and pure functions do the choosing, counting and wording. A swap is worked
out by one ranked list of card pairs per check, so "next idea" and "not in another war deck" are filters on that list. The daily
card-list job also keeps three picture addresses per card; the daily top-deck job also keeps battles and wins per pair of cards. The
web app gets a tab bar, one theme and small shared parts (card picture, "behind a tap", copy link) that both screens use.

## Technical Context

**Language/Version**: TypeScript 6 (strict, no `any`), Node ≥ 22 for tooling

**Primary Dependencies**: Existing ones, plus `@fontsource/luckiest-guy` (Apache-2.0; research R9)

**Storage**: Cloudflare D1. New table `top_deck_pair`; three new nullable columns on `card` ([data-model.md](./data-model.md))

**Testing**: Vitest in workerd (API), Vitest in Node for the pure modules (Stryker), jsdom (web), Playwright with axe. Synthetic
fixtures only

**Target Platform**: Cloudflare Workers Free; mobile browsers from 360 px wide

**Project Type**: Web application (`apps/api` + `apps/web`)

**Performance Goals**: Under 2 seconds on a mid-range phone with 5,000 battles stored (SC-006)

**Constraints**: 10 ms CPU and 50 outbound calls per invocation; under 50% of every free daily limit (SC-009, research R8); no
player's name or tag, and no clan tag, in a response (FR-027, FR-032)

**Scale/Scope**: One owner, a handful of viewers; no more game API calls than before

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design (below)._

| Principle                            | How the plan complies                                                                              | Status               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------- | -------------------- |
| I. Non-commercial                    | The notice stays in `Layout`, outside every state, with room above the tab bar (FR-036)            | Pass                 |
| II. No trademarks in branding        | The game's name is only in the copy buttons; page titles and manifest name unchanged               | Pass                 |
| III. Single, rate-limited client     | No new game API call. The new counts come from logs the job already reads                          | Pass                 |
| IV. Validate before storing          | Picture addresses are checked one by one; a bad one is left out and reported                       | Pass                 |
| V. Battles stored once               | Battles are only read                                                                              | Pass                 |
| VI. Honest statistics                | Minimums stay in `samples.ts`; a claim below its minimum has no field to be sent in                | Pass                 |
| VII. Explainable advice / AI         | Fixed templates; no AI                                                                             | Pass                 |
| VIII. No secrets, synthetic fixtures | No new secret; fixtures synthetic; pictures are stubbed in browser tests                           | Pass                 |
| IX. Tier-3 files                     | None edited. The licence list needs one more licence for Inter: proposed in an issue (research R9) | Pass                 |
| X. Authenticated, fail closed        | Both routes sit behind the existing Access middleware; tested without a token                      | Pass                 |
| XI. Free-tier first                  | Research R8: under 50%                                                                             | Pass (no ADR needed) |
| XII. Non-member retention            | The new counts hold card IDs only                                                                  | Pass                 |

**Tier of the work** (factory/policy.yml): tier 2.

**One exception, approved by the owner in a session on 2026-12-29**: `apps/api/test/auth/access.test.ts` also checks the
security headers, so FR-005's picture host changes its expected header by one entry. `CLAUDE.md` puts auth changes in their own
PR; the owner chose to keep this line in the feature PR. No sign-in code or sign-in test changes.

## Project Structure

### Documentation (this feature)

```text
specs/006-deck-doctor-v2/
├── spec.md, plan.md, research.md, data-model.md, quickstart.md
├── contracts/deck-doctor-api.md   # the routes, claims and copy link
├── contracts/today-api.md         # what changes in GET /api/today
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
apps/api/
├── migrations/0005_deck_doctor_v2.sql
└── src/
    ├── cards/pictures.ts                       # which picture addresses may be stored (pure)
    ├── deck-doctor/
    │   ├── ladder.ts, trend.ts, card-levels.ts # pure: the Ladder deck, its trend, the game's levels
    │   ├── swaps.ts, ideas.ts                  # pure: ranked swaps; checks, reasons, up to 3 ideas
    │   ├── war-week.ts, war-decks.ts           # pure: when a war week starts; its decks
    │   ├── views.ts, contract.ts, load.ts, routes.ts, claims.ts, evidence.ts
    │   └── (removed: archetypes, levels, time-pattern, suggestions, swap)
    ├── ingest/{card-list-sync,top-deck-sample}.ts
    ├── security-headers.ts
    └── today/{contract,load,race-position}.ts
apps/web/src/
├── index.css, App.tsx
├── components/{Layout,TabBar,Reveal,CardPicture,CopyDeck}.tsx
├── components/deck-doctor/, components/today/
└── lib/{deck-doctor,format,use-today}.ts
e2e/{deck-doctor,today,a11y}.spec.ts
docs/architecture/, docs/runbooks/, docs/playbook.md, docs/product/vision.md
```

**Structure Decision**: Extend both apps. Rules are pure and separate from D1 reads, as in F3 and F4.

## Order of work

The new routes and screens are added beside the old ones; the old routes, panels and rules go in one later task, so every commit
builds and passes its tests.

## Owner steps (outside the repository; not agent tasks)

1. Compare the preview with the mockups: this plan was made from the spec's written description of them.
2. Decide the licence question for Inter (research R9).
3. After the first `card-list-sync` (05:15 UTC) card pictures show; until then cards show by name. After the first
   `top-deck-sample` (07:15 UTC) top players' win rates rank the swaps.
4. Check the war week against real data (quickstart §3).
5. On a phone with the game installed, press a copy button and confirm the game opens with those 8 cards (SC-004).

## Post-design Constitution Check

Re-checked after research, data model and contracts: no violations. No Complexity Tracking entry is needed.
