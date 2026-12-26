---
description: "Task list for F4 Deck doctor"
---

# Tasks: Deck doctor (F4)

**Input**: Design documents from `/specs/004-deck-doctor/` (plan.md, spec.md, research.md, data-model.md, contracts/,
quickstart.md)

**Tests**: Required (CLAUDE.md, "Write the failing test first"): each task starts with its failing tests. Fixtures are
synthetic; nothing calls the real API.

**Organization**: One task = one `ready` issue = one commit. AS = acceptance scenario. `api/` means `apps/api/`, `web/`
means `apps/web/`.

**Issues**: T001–T025 are ianomclean/elixir-edge#124 to #148, in order (T*n* is #(123 + _n_)).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task serves (US1–US6)

---

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 [P] Add the optional secret `HC_TOP_DECK_SAMPLE_URL` and the three message interfaces (contracts/top-deck-job.md) to `api/src/env.ts`; name the secret in `docs/architecture/README.md`. Test first: `api/test/env.test.ts`: it is not set in tests (FR-022)
- [x] T002 [P] Add synthetic UK and global ranking fixtures and top players' battle logs to `api/test/fixtures/`, built by `api/test/fixtures/build-f4-fixtures.ts`, and `api/test/support/f4.ts` with helpers for storing battles with chosen decks, slots, levels, modes and times. Test first: `api/test/fixtures/fixtures.test.ts` lists them and finds only synthetic tags and names (FR-024)

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T003 Add `top_deck_sample` (`top_deck_sample.sampled_at`, `top_deck_sample.batch`, `top_deck_sample.players_read` in data-model.md), `top_deck_win_condition` (`top_deck_win_condition.sampled_at`, `top_deck_win_condition.batch`, `top_deck_win_condition.card_id`, `top_deck_win_condition.decks`, `top_deck_win_condition.average_elixir` in data-model.md), `card.elixir_cost` (data-model.md) and two endpoint CHECK values to `api/src/db/schema.ts`; generate `api/migrations/0004_deck_doctor.sql`; add synthetic rows to `api/seed/preview.sql`; update the Data model table in `docs/architecture/README.md`. Test first: `api/test/db/f4-schema.test.ts`: exact columns, CHECKs, rebuilt tables keep their rows; `api/test/seed.test.ts` (FR-017, FR-019, FR-025; SC-007)
- [x] T004 [P] Add the card-role list in `api/src/deck-doctor/card-roles.ts` (research R5). Test first: `api/test/deck-doctor/card-roles.test.ts`: unique IDs, no spell or building flies, spell sizes don't overlap, each playbook example is classified, a missing card is "not classified" (FR-014, FR-015)
- [x] T005 [P] Move the minimum samples to `api/src/deck-doctor/samples.ts` and share one loss-rate ranking between F3's nemesis card and "cards you lose to" in `api/src/deck-doctor/loss-rates.ts`. Test first: `api/test/deck-doctor/loss-rates.test.ts`: order before rounding, ties, at most 10, only above overall, 5 and 6 battles, all lost, all won; the nemesis tests pass unchanged (US2 AS 1–3; FR-006, FR-008; SC-001)
- [x] T006 Add battle records and deck identity in `api/src/deck-doctor/records.ts` (research R1, R3), their query in `api/src/deck-doctor/load.ts`, the strict contract in `api/src/deck-doctor/contract.ts`, `api/src/deck-doctor/routes.ts` mounted in `api/src/index.ts` with the date range and the deck list, and `api/openapi.json`; document the routes in `docs/architecture/README.md`. Test first: `api/test/deck-doctor/records.test.ts` and `api/test/deck-doctor/overview.test.ts`: order and levels ignored, slots kept, clanmates' battles, duels, 2v2, boats and odd deck sizes left out, latest deck first, 403 without a token, no outbound request, no name or tag; `api/test/today/openapi.test.ts` (US1 AS 1, 2, 5; US2 AS 6; FR-002, FR-004, FR-005, FR-026, FR-027)
- [x] T007 Choose the screen from the path in `web/src/App.tsx`, link to it from the Today screen, and add `web/src/lib/use-api.ts`, `web/src/lib/deck-doctor.ts` and `web/src/components/deck-doctor/DeckDoctorScreen.tsx` with the date range and deck list. Test first: `web/src/components/deck-doctor/screen.test.tsx`: opens on all decks, each deck links to its view, loading, empty and failed states, offline shows no figures, titles, the notice in every state (FR-001, FR-002, FR-003, FR-005, FR-028)

**Checkpoint**: A screen that lists the decks played.

## Phase 3: User Story 1 - See how each deck is doing (Priority: P1) 🎯 MVP

**Goal**: Each deck's win rate by mode.

**Independent Test**: Load a deck's view over hand-made battles in several modes.

- [x] T008 [US1] Add `api/src/deck-doctor/decks.ts` (win rate by mode) and the deck route's `modes`. Test first: `api/test/deck-doctor/decks.test.ts` and `deck-view.test.ts`: AS 1–5, 4 and 5 battles, an unknown deck is 404 (US1 AS 1–5; FR-003, FR-006, FR-007)
- [x] T009 [US1] Show them in `web/src/components/deck-doctor/ModesPanel.tsx`. Test first: `web/src/components/deck-doctor/modes.test.tsx`: "60%, n=5", "4 of the 5 battles needed" (US1 AS 3, 4; FR-006, FR-007)

## Phase 4: User Story 2 - See what beats me (Priority: P1)

**Goal**: Cards and archetypes the owner loses to.

**Independent Test**: Load both views over hand-made battles with known rates.

- [x] T010 [US2] Add `api/src/deck-doctor/archetypes.ts` and the `cards` and `archetypes` panels to both routes. Test first: `api/test/deck-doctor/archetypes.test.ts` and `matchups.test.ts`: AS 1–6, 3 and 4 battles, no listed win condition, lowest first, a name not stored (US2 AS 1–6; FR-006, FR-008, FR-009)
- [x] T011 [US2] Show them in `web/src/components/deck-doctor/CardsPanel.tsx` and `ArchetypesPanel.tsx`. Test first: `web/src/components/deck-doctor/matchups.test.tsx`: the wording of AS 1, too few, none above overall (US2 AS 1–4; FR-006, FR-008, FR-009)

## Phase 5: User Story 3 - See the evidence (Priority: P1)

**Goal**: Exactly the battles behind each claim.

**Independent Test**: Open every kind of claim and compare its battles with those counted.

- [x] T012 [US3] Add `api/src/deck-doctor/claims.ts` and `evidence.ts` and the battles route (contracts/deck-doctor-api.md, claims for modes, cards and archetypes). Test first: `api/test/deck-doctor/evidence.test.ts`: each claim lists exactly n battles, newest first, across pages; no name or tag; the same after the 90-day deletion; bad input is 400 (US3 AS 1–3; FR-023, FR-026; SC-003)
- [ ] T013 [US3] Add `web/src/components/deck-doctor/BattlesScreen.tsx` and link every claim to it. Test first: `web/src/components/deck-doctor/battles.test.tsx`: UK time, mode, result, crowns, both decks with levels, paging, every claim linked (US3 AS 1, 2; FR-023)

## Phase 6: User Story 4 - Check my deck's make-up (Priority: P2)

**Goal**: The coverage checklist and elixir comparison.

**Independent Test**: Check hand-made decks, and run the job over fixtures with known averages.

- [ ] T014 [US4] Store `card.elixir_cost` (data-model.md) in `api/src/ingest/card-list-sync.ts`. Test first: `api/test/ingest/card-list-sync.test.ts`: stored, updated, empty where the game gives none, replay never changes it (FR-017, FR-024)
- [ ] T015 [P] [US4] Add `api/src/deck-doctor/elixir.ts` and `top-decks.ts` (a player's deck from a log; counts per win condition; adding batches up). Test first: `api/test/deck-doctor/elixir.test.ts` and `top-decks.test.ts`: latest Path of Legends battle, one 8-card deck, two win conditions, cards with no cost, weighted averages, 90% exactly (FR-018, FR-019, FR-021)
- [ ] T016 [US4] Add the ranking and log fetches to `api/src/ingest/client.ts`, `api/src/ingest/top-deck-sample.ts`, its schedule, messages and check in `api/src/jobs.ts`, and replay in `api/src/ingest/replay.ts` (contracts/top-deck-job.md). Test first: `api/test/ingest/top-deck-sample.test.ts`, `schedule.test.ts`, `f4-jobs.test.ts`: players in both lists read once, at most 10 calls a run, a repeated batch counted once, incomplete kept out and deleted by the next, an older finish never replaces a newer sample, signals, no tag stored outside raw responses, no top player's battle stored (FR-018 to FR-022, FR-024; SC-007, SC-008)
- [ ] T017 [US4] Add `api/src/deck-doctor/coverage.ts` and the deck route's `coverage` and `elixir`. Test first: `api/test/deck-doctor/coverage.test.ts` and `make-up.test.ts`: AS 1–6, an unclassified card, two win conditions, none, a sample exactly 48 hours old and just over (US4 AS 1–6; FR-010, FR-014, FR-015, FR-021)
- [ ] T018 [US4] Show them in `web/src/components/deck-doctor/CoveragePanel.tsx` and `ElixirPanel.tsx`. Test first: `web/src/components/deck-doctor/make-up.test.tsx`: "1 of 2", optional, can't be checked, "no top-player decks to compare", out of date (US4 AS 1–6; FR-010, FR-015, FR-021)

## Phase 7: User Story 5 - See whether levels or timing are the problem (Priority: P2)

**Goal**: The level gap and time pattern.

**Independent Test**: Load the views over hand-made battles with known levels and times.

- [ ] T019 [US5] Add `api/src/deck-doctor/levels.ts` and the `levels` panel and claims. Test first: `api/test/deck-doctor/levels.test.ts` and `level-gap.test.ts`: AS 1–3, mixed rarities, draws, evidence equals n (US5 AS 1–3; FR-011, FR-023)
- [ ] T020 [US5] Add `api/src/deck-doctor/time-pattern.ts` and the `time` panel and claims. Test first: `api/test/deck-doctor/time-pattern.test.ts` and `timing.test.ts`: AS 4–6, exactly 30 minutes, a draw ends a losing run, both clock changes, UK hours against `Intl`, duels counted, evidence equals n (US5 AS 4–6; FR-004, FR-012, FR-023)
- [ ] T021 [US5] Show them in `web/src/components/deck-doctor/LevelsPanel.tsx` and `TimePanel.tsx`. Test first: `web/src/components/deck-doctor/levels-time.test.tsx` (US5 AS 1–6; FR-006, FR-011, FR-012)

## Phase 8: User Story 6 - Get plain suggestions (Priority: P2)

**Goal**: At most three fixed-template suggestions with their evidence.

**Independent Test**: Give the rules results that fire each check and compare the text.

- [ ] T022 [US6] Add `api/src/deck-doctor/swap.ts` and `suggestions.ts` and the deck route's `suggestions` (research R6). Test first: `api/test/deck-doctor/swap.test.ts`, `suggestions.test.ts` and `advice.test.ts`: AS 1–5, each threshold exactly and just below, order, joining, each swap rule and tie, evidence for each figure (US6 AS 1–5; FR-013, FR-015, FR-016, FR-023)
- [ ] T023 [US6] Show them in `web/src/components/deck-doctor/SuggestionsPanel.tsx`. Test first: `web/src/components/deck-doctor/suggestions.test.tsx`: text, links, none found (US6 AS 1, 5; FR-013, FR-023)

## Phase 9: Polish & Cross-Cutting Concerns

- [ ] T024 [P] Write `docs/runbooks/deck-doctor.md` (the job, its check and secret, the card-role list) and update `docs/architecture/threat-model.md` and the Cron row of `docs/architecture/README.md`. Test first: none (docs)
- [ ] T025 Add `e2e/deck-doctor.spec.ts` (axe, 360 px, load time, links to evidence), the F4 budget in `api/test/ingest/budget.test.ts`, and `api/test/deck-doctor/scale.test.ts` and `privacy.test.ts` (rows read and time at 5,000 battles, no name or tag stored or sent); run quickstart.md §1. Test first: these are the tests (FR-026; SC-002, SC-005, SC-006, SC-007, SC-009)

---

## Dependencies & Execution Order

- T001 and T002 have no dependencies. T003 needs T001. T004 and T005 need nothing. T006 needs T002, T003 and T005; T007
  needs T006.
- **US1** T008 → T009. **US2** T010 (needs T004) → T011. **US3** T012 (needs T008, T010) → T013. **US4** T014, T015 →
  T016 → T017 → T018. **US5** T019, T020 (need T012) → T021. **US6** T022 (needs T010, T017, T019, T020) → T023.
- T024 and T025 come last.

## Parallel Example

```text
T001, T002, T004 and T005 touch different files; T014 and T015 can run together.
```

## Implementation Strategy

One branch, one PR, one commit per task, in the order above. The MVP is Phases 1 to 3; User Story 3 completes "every insight
links to its battles". Each checkpoint leaves a working screen.
