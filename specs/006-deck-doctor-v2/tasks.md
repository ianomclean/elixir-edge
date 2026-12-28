---
description: "Task list for F4b Deck doctor v2 and Today redesign"
---

# Tasks: Deck doctor v2 and Today redesign (F4b)

**Input**: Design documents from `/specs/006-deck-doctor-v2/` (plan.md, spec.md, research.md, data-model.md, contracts/,
quickstart.md)

**Tests**: Required (CLAUDE.md, "Write the failing test first"): each task starts with its failing tests. Fixtures are
synthetic; nothing calls the real API.

**Organization**: One task = one `ready` issue = one commit. AS = acceptance scenario. `api/` means `apps/api/`, `web/`
means `apps/web/`.

**Issues**: T001–T024 are ianomclean/elixir-edge#156 to #179, in order (T*n* is #(155 + _n_)).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: The user story the task serves (US1–US5)

---

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 [P] Set the look in `web/src/index.css` (colours of FR-001 and research R10, 16-pixel panels), add the display font as `@fontsource/luckiest-guy`, and match the theme colour in `web/index.html` and `web/vite.config.ts` (research R9). Test first: `web/src/theme.test.ts`: every text colour has at least 4.5 to 1 on every background it is used on, the spec's colours are exact, no font or picture address of another site (FR-001; SC-007)

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T002 Add `card.picture`, `card.picture_evolution`, `card.picture_hero` (`card.picture`, `card.picture_evolution`, `card.picture_hero` in data-model.md) and `top_deck_pair` (`top_deck_pair.sampled_at`, `top_deck_pair.batch`, `top_deck_pair.win_condition_id`, `top_deck_pair.card_id`, `top_deck_pair.battles`, `top_deck_pair.wins` in data-model.md) to `api/src/db/schema.ts`; generate `api/migrations/0005_deck_doctor_v2.sql`; add synthetic rows to `api/seed/preview.sql`; update the Data model table in `docs/architecture/README.md`. Test first: `api/test/db/f4b-schema.test.ts`: exact columns and CHECKs, stored cards survive; `api/test/seed.test.ts` (FR-033, FR-038; SC-009)
- [x] T003 Store each card's picture addresses: `api/src/cards/pictures.ts` and `api/src/ingest/card-list-sync.ts`, with a warning for each card with a bad one. Test first: `api/test/cards/pictures.test.ts` and `api/test/ingest/card-pictures.test.ts`: HTTPS and exactly the one host, a bad one left out and reported with the rest of the card stored, updated when changed, replay never replaces (FR-033, FR-034)
- [x] T004 [P] Allow pictures from exactly one more host in `api/src/security-headers.ts`; update `docs/architecture/threat-model.md` and the request pipeline in `docs/architecture/README.md`. Test first: `api/test/security-headers.test.ts`: the exact `img-src`, no other host in any directive, no referrer (FR-005, FR-019)
- [ ] T005 Give every card in a response its elixir cost and the picture for its slot, levels on the game's scale (`api/src/deck-doctor/card-levels.ts`, research R7), and claims a mode and 10-day windows (`api/src/deck-doctor/claims.ts`, contracts/deck-doctor-api.md). Test first: `api/test/deck-doctor/card-levels.test.ts`, `card-pictures.test.ts` and `claims.test.ts`: the slot's own picture or else the standard one, levels of different rarities, each claim in one mode, the clock change (FR-004, FR-006, FR-007, FR-011)
- [ ] T006 Add the shared parts `web/src/components/CardPicture.tsx`, `Reveal.tsx` and `Panel.tsx`. Test first: `web/src/components/parts.test.tsx`: name as text alternative and in place of a picture that fails, cost and level, no referrer, "?" for no cost, opens and closes by the same button (US5 AS 2, 3; FR-003, FR-004)

**Checkpoint**: Pictures, levels and colours ready for both screens.

## Phase 3: User Story 5 - One look and one way around (Priority: P2, first because both screens sit in it)

**Goal**: A tab bar and one layout.

**Independent Test**: Open each screen by keyboard and on a small display.

- [ ] T007 [US5] Add the bottom tab bar in `web/src/components/TabBar.tsx` and use it in `web/src/components/Layout.tsx` and `web/src/App.tsx`. Test first: `web/src/App.test.tsx`: Today and Deck doctor only, the current one marked, the notice on every screen (US5 AS 1; FR-002, FR-036)

## Phase 4: User Story 1 - See how my Ladder deck is doing (Priority: P1) 🎯 MVP

**Goal**: The Ladder deck, its figures and what beats it.

**Independent Test**: Load the tab over hand-made battles with known figures.

- [ ] T008 [US1] Choose the Ladder deck and name it in `api/src/deck-doctor/ladder.ts`, and work out its trend in `api/src/deck-doctor/trend.ts`. Test first: `api/test/deck-doctor/ladder.test.ts` and `trend.test.ts`: most used in the last 50, ties to the latest, fewer than 50, two win conditions, none, 4 and 5 battles in a window, UK days across a clock change (US1 AS 1, 2, 8; FR-008, FR-009)
- [ ] T009 [US1] Add `GET /api/deck-doctor/ladder` (contracts/deck-doctor-api.md) in `api/src/deck-doctor/views.ts`, `contract.ts`, `load.ts` and `routes.ts`, and to `api/openapi.json` and `docs/architecture/README.md`. Test first: `api/test/deck-doctor/ladder-view.test.ts`: win rate, elixir comparison, what beats it (at most 4), chips, no ladder battle, every claim's battles, 403 without a token (US1 AS 1–7; FR-006 to FR-012, FR-018, FR-032, FR-035)
- [ ] T010 [US1] Show it in `web/src/components/deck-doctor/LadderTab.tsx`, `DeckCards.tsx`, `Tiles.tsx`, `TrendLine.tsx`, `BeatsPanel.tsx` and `Chips.tsx`. Test first: `web/src/components/deck-doctor/ladder.test.tsx`: name and count, 8 pictures, tiles, too few, trend gaps and its text, bars with marker and links, chips with their cards (US1 AS 1, 3–8; FR-003, FR-008 to FR-012, FR-018)
- [ ] T011 [US1] Restyle the evidence list in `web/src/components/deck-doctor/BattlesScreen.tsx` with pictures, and carry the mode in its links. Test first: `web/src/components/deck-doctor/battles.test.tsx` (US1 AS 5; FR-004, FR-007)

## Phase 5: User Story 2 - Get a swap I can use (Priority: P1)

**Goal**: One card out, one in, with reasons and a copy button.

**Independent Test**: Give the rules hand-made decks, collections, samples and results.

- [ ] T012 [US2] Count battles and wins per win condition and card in `api/src/deck-doctor/top-decks.ts` and store them in `api/src/ingest/top-deck-sample.ts` (`top_deck_pair.battles`, `top_deck_pair.wins` in data-model.md). Test first: `api/test/deck-doctor/top-pairs.test.ts` and `api/test/ingest/top-deck-pairs.test.ts`: every Path of Legends battle with one deck a side, a draw, two win conditions, repeated batch, incomplete sample, latest only, no tag or name, no more calls, rows bounded (FR-038; SC-009)
- [ ] T013 [US2] Rank swaps in `api/src/deck-doctor/swaps.ts`: which role answers a card, which card comes in, which goes out (research R6). Test first: `api/test/deck-doctor/swaps.test.ts`: each row of FR-015's table, 19 and 20 sampled battles, ties, level, elixir, never a win condition, no new gap (US2 AS 2, 3, 7, 10–20; FR-015, FR-016)
- [ ] T014 [US2] Turn checks into up to 3 ideas with reasons in `api/src/deck-doctor/ideas.ts` and add them to the ladder route. Test first: `api/test/deck-doctor/ideas.test.ts` and `ladder-ideas.test.ts`: order of checks, joined ones, next best, no pair twice, the four templates and 80 characters, same data same ideas, out of date, evidence counts (US2 AS 1, 8–10, 16, 17, 19, 21; FR-013, FR-014, FR-017; SC-003)
- [ ] T015 [US2] Show them in `web/src/components/deck-doctor/SwapPanel.tsx` with `web/src/components/CopyDeck.tsx`, and tag the card out in the deck. Test first: `web/src/components/deck-doctor/swap.test.tsx`: cycling, one idea, the exact link, its attributes, no swap found, opened for a nemesis card (US2 AS 1, 4–6, 8, 16, 21; FR-008, FR-013, FR-017, FR-019, FR-030; SC-004)

## Phase 6: User Story 3 - Check my war decks (Priority: P1)

**Goal**: The four war decks, clashes and fixes.

**Independent Test**: Load the tab over hand-made war weeks.

- [ ] T016 [US3] Work out the war week in `api/src/deck-doctor/war-week.ts` and its decks in `war-decks.ts` (research R3 to R5). Test first: `api/test/deck-doctor/war-week.test.ts` and `war-decks.test.ts`: index and no index, a passed day end, duels cut by round against the fixtures, boats, edited decks, numbering, shared cards, which is selected (US3 AS 1–6, 10, 11; FR-020 to FR-024)
- [ ] T017 [US3] Add `GET /api/deck-doctor/war` in `api/src/deck-doctor/war-view.ts` and to `api/openapi.json` and `docs/architecture/README.md`. Test first: `api/test/deck-doctor/war-view.test.ts`: this week and last, played today, training day, too few, a card in that is in no other deck, no war battles, 403 without a token (US3 AS 1–11; FR-020 to FR-024, FR-032, FR-035; SC-003)
- [ ] T018 [US3] Show them in `web/src/components/deck-doctor/WarTab.tsx`. Test first: `web/src/components/deck-doctor/war.test.tsx`: banner, week, played today in words, one selected, tapping another, the copy button with and without a swap (US3 AS 1–3, 6, 8–12; FR-020 to FR-024)

## Phase 7: User Story 4 - See my day at a glance (Priority: P2)

**Goal**: Today as tiles, bars, a ring and rows.

**Independent Test**: Load the screen over hand-made days.

- [ ] T019 [US4] Send the race's bars, the last battles' details and the nemesis picture from `api/src/today/load.ts`, `contract.ts` and `race-position.ts` (contracts/today-api.md). Test first: `api/test/today/bars.test.ts` and `last-battles.test.ts`: race order, no tag, each mode, one deck a side, no win condition, no trophy change (US4 AS 3, 5–8; FR-027, FR-029, FR-031, FR-032)
- [ ] T020 [US4] Show the header, clan war, since midnight and nemesis in `web/src/components/today/`. Test first: `web/src/components/today/{header,war,day,nemesis}.test.tsx` (US4 AS 1–5; FR-025 to FR-030)
- [ ] T021 [US4] Show the last 5 battles, headline and UK rank, in FR-025's order. Test first: `web/src/components/today/{battles,rank,headline,order}.test.tsx` (US4 AS 6–8; FR-025, FR-031, FR-037)

## Phase 8: Polish & Cross-Cutting Concerns

- [ ] T022 Remove F4's routes, panels and rules that nothing uses now: `api/src/deck-doctor/{archetypes,levels,time-pattern,suggestions,swap}.ts`, their claims, tests and web panels; regenerate `api/openapi.json`. Test first: `api/test/today/openapi.test.ts`: only the routes of contracts/deck-doctor-api.md (FR-012)
- [ ] T023 Check both screens in a browser: `e2e/deck-doctor.spec.ts`, `e2e/today.spec.ts`, `e2e/fixtures.ts`; and stored data and cost: `api/test/deck-doctor/{scale,privacy}.test.ts`, `api/test/ingest/budget.test.ts`. Test first: these are the tests: axe, 360 px, three lines at most, tab bar covers nothing, the copy link under the real headers, pictures that arrive late move nothing, under 2 seconds (US5 AS 1, 2, 4; FR-005, FR-019, FR-036; SC-006 to SC-009)
- [ ] T024 [P] Point `docs/playbook.md`, `docs/product/vision.md`, `docs/runbooks/{deck-doctor,today-screen}.md`, `specs/003-today-screen/spec.md` and `specs/004-deck-doctor/spec.md` to this spec, and run quickstart.md §1. Test first: none (documents only) (spec, "Notes for the plan")

---

## Dependencies & Execution Order

- T001 and T002 first. T003 needs T002; T005 needs T002; T006 needs T001; T007 needs T006.
- US1: T008 → T009 → T010 → T011, after T005 and T007.
- US2: T012 needs T002; T013 → T014 (needs T009, T012) → T015 (needs T010).
- US3: T016 → T017 (needs T014) → T018 (needs T015).
- US4: T019 needs T005; T020 and T021 need T019 and T006.
- T022 needs every screen; T023 needs T022; T024 last.

**Parallel**: T001 with T002; T004 with any; T012 and T013 beside US1; US4 beside US2 and US3.

## Implementation Strategy

MVP: Phases 1 to 4 (the Ladder deck). Then US2, US3 and US4 in order, each leaving both screens working.
