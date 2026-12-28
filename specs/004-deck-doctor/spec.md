# Feature Specification: Deck doctor (F4)

**Feature Branch**: `claude/zealous-darwin-xkk0xp`

**Created**: 2026-12-26

**Status**: Ready

**Changed by**: [F4b](../006-deck-doctor-v2/spec.md#what-this-replaces) replaces which panels the deck doctor shows, its suggestions and its card roles. Its table lists each rule
replaced; the others still apply.

**Input**: Issue #100, "F4 Deck doctor": "Implement the rules in docs/playbook.md "How the deck doctor finds weaknesses" exactly, including the minimum sample sizes. Every insight shows n and links to the battles behind it. Suggestions are template-based, not AI-generated."

## Clarifications

### Session 2026-12-26

Answered from issue #100, `docs/playbook.md` and `docs/product/` only.

- Q: What makes two decks the same? → A: The same 8 cards, in any order, with the same cards in Evolution or Hero slots
  (playbook, "Deck identity") (FR-002).
- Q: Which modes are win rates split by? → A: Ladder or Path of Legends, war, and other (playbook, "Win rate") (FR-007).
- Q: What shows when a check is below its minimum sample? → A: No claim. The deck doctor "stays quiet when the sample is
  too small" (playbook) (FR-006).
- Q: Does AI write any of the advice? → A: No. Suggestions are template-based (issue #100; playbook, "Suggestions")
  (FR-013).
- Q: What does "links to the battles behind it" cover? → A: Every insight (issue #100) and every suggestion (playbook), so
  that the owner can see the evidence (FR-023).

These ten could not be answered from those sources. The owner decided them on the spec PR, accepting the suggested default for
all but question 7:

- Q: Where does the elixir comparison get top players' decks? → A: F4 adds one small daily job that reads the battle logs F7
  names (top 50 UK and top 100 global players), takes each player's latest Path of Legends deck, and stores only a deck count
  and an average elixir per win condition: no tags, names or decks. The comparison shows from 1 deck upwards, always with its
  n. F7 extends the job later (FR-018 to FR-022).
- Q: May F4 store each card's elixir cost? → A: Yes, one extra field on F3's card list, from the same daily fetch (FR-017).
- Q: Who decides which cards are win conditions, air defence, small spells, big spells, buildings and tank killers? → A: A
  list kept in the repository, drafted with the plan and approved by the owner by PR. A card not on the list yet is shown as
  "not classified" (FR-014, FR-015).
- Q: How far back do the figures go? → A: Every stored battle since sync was switched on, with the date range shown (FR-005).
- Q: Which battles count? → A: Only battles with one player and one 8-card deck on each side, as for F3's nemesis card, so
  the "war" win rate covers single war battles, not duels or boat battles. The time pattern counts every battle the owner
  played (FR-004).
- Q: Are the cards, archetypes and level gap worked out per deck or over all decks? → A: Both. The screen opens on "All
  decks", and choosing a deck shows the same checks for it alone. The minimum samples apply separately to each view (FR-003).
- Q: What counts as under- or over-levelled? → A: Decided by the owner: a deck is under- or over-levelled only when its
  average card level differs from the opponent's by 0.5 or more. Within 0.5 is "even" (FR-011).
- Q: In the time pattern, what is a session, and does the 20-battle minimum apply to each hour or in total? → A: A session
  ends after 30 minutes without a battle. The check opens at 20 battles in total, and a rate for one hour, one session length
  or the tilt detector also needs 5 battles of its own (FR-012).
- Q: When does a check "fire" and so produce a suggestion? → A: At the thresholds in FR-013, for example a loss rate 10 or
  more percentage points above the overall rate. At most three suggestions are shown.
- Q: How is a swap such as "Valkyrie for Musketeer" chosen? → A: By the fixed rule in FR-016. The card to add is the owner's
  highest-level card that fills the gap; the card to remove is the one closest to it in elixir that isn't needed to pass
  another check. If there is no such pair, only the gap is named.

## Rules from the playbook _(acceptance criteria)_

Copied word for word from `docs/playbook.md`, "How the deck doctor finds weaknesses". These are the acceptance criteria.
The requirements below only say how to apply them; where the two differ, this section wins.

> The deck doctor uses simple, explainable statistics, not a black box. Every claim it makes shows its sample size, and it stays quiet when the sample is too small. These rules go into the deck-doctor spec as acceptance criteria, so agents implement exactly this.

| Check              | How it's worked out                                                                                                                                                                                                     | Shown when                             |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Deck identity      | A deck is your 8 cards sorted into a signature; a different Evolution or Hero slot counts as a different deck                                                                                                           | Always                                 |
| Win rate           | Wins ÷ battles for that deck, by mode (ladder or Path of Legends, war, other)                                                                                                                                           | 5+ battles                             |
| Cards you lose to  | For each opponent card: your loss rate when it's in their deck, compared with your overall loss rate. Ranked by the difference, e.g. "you lose 71% when they have Mega Knight (n=14) vs 48% overall"                    | The card appears in 6+ of your battles |
| Archetype matchups | The opponent's win condition (Hog Rider, Golem, X-Bow and so on) is taken from a maintained list of win-condition cards; win rate per archetype                                                                         | 4+ battles against it                  |
| Coverage gaps      | Rule list: at least 2 cards that hit air, 1 small spell, 1 big spell or second spell, a win condition, a tank killer; a building is flagged as optional                                                                 | Always, as a checklist                 |
| Elixir             | Average elixir cost, compared with the average of top-player decks using your win condition                                                                                                                             | Always                                 |
| Level gap          | Your card levels against opponents' in the same battles; wins and losses split by whether you were under- or over-levelled                                                                                              | 10+ battles                            |
| Time pattern       | Win rate by hour of day and by session length (tilt detector: losses after 3 losses in a row)                                                                                                                           | 20+ battles                            |
| Suggestions        | Two or three sentences generated from the numbers above, e.g. "Your deck has one air-targeting card and you lose 70% to Balloon. Consider swapping Valkyrie for Musketeer." Template-based in v1, not invented by an AI | When a check fires                     |

> Two safeguards keep it honest. A test suite fixes the maths on hand-made battle logs, with mutation testing to prove the tests would catch a wrong sign or an off-by-one. And every suggestion links back to the battles behind it, so you can see the evidence.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See how each deck is doing (Priority: P1)

As the owner, I want each deck I've played with its win rate by mode, so that I know which decks work and where.

**Why this priority**: Every other check builds on recognising decks and counting their battles correctly.

**Independent Test**: Load the screen over hand-made battles with several decks and modes, and compare the decks, counts and
rates with those worked out by hand.

**Acceptance Scenarios**:

1. **Given** two battles with the same 8 cards in a different order or at different levels, **When** the screen opens,
   **Then** they count as one deck.
2. **Given** two battles with the same 8 cards but a different card in an Evolution or Hero slot, **When** the screen opens,
   **Then** they count as two decks.
3. **Given** a deck with 3 wins, 1 loss and 1 draw in ladder, **When** it is shown, **Then** its ladder win rate is 60%, n=5.
4. **Given** a deck with 4 war battles and 5 ladder battles, **When** it is shown, **Then** the ladder rate shows with n=5,
   and war shows no rate, only that 4 of the 5 battles needed have been played.
5. **Given** a stored battle between two clanmates that the owner did not play, **When** the screen opens, **Then** it
   affects no figure.

---

### User Story 2 - See what beats me (Priority: P1)

As the owner, I want the opponent cards and archetypes I lose to most, so that I know why I'm losing.

**Why this priority**: It is the main reason for the screen: "why you're losing, not just that you are".

**Independent Test**: Load the screen over hand-made battles with known loss rates per card and win condition, and check the
order, figures and those left out.

**Acceptance Scenarios**:

1. **Given** Mega Knight in 14 of 50 battles with 10 of those lost, and 24 of the 50 lost, **When** the screen opens,
   **Then** it shows "you lose 71% when they have Mega Knight (n=14) vs 48% overall (n=50)".
2. **Given** a card in 5 battles, all lost, **When** the screen opens, **Then** no rate is shown for it.
3. **Given** two cards with different loss rates, **When** they are listed, **Then** the one further above the overall loss
   rate comes first.
4. **Given** 4 battles against Hog Rider decks and 3 against Golem decks, **When** the screen opens, **Then** a win rate with
   n=4 shows for Hog Rider and none shows for Golem.
5. **Given** an opponent deck with two win conditions, **When** archetypes are worked out, **Then** the battle counts once
   for each.
6. **Given** duel, 2v2 and boat battles, **When** cards and archetypes are worked out, **Then** they are not counted.

---

### User Story 3 - See the evidence (Priority: P1)

As the owner, I want to open the battles behind any claim, so that I can check it rather than trust it.

**Why this priority**: The issue requires it of every insight, and it is what makes the advice explainable.

**Independent Test**: Follow the link from every kind of claim and check that the battles listed are exactly those counted.

**Acceptance Scenarios**:

1. **Given** a claim with n=14, **When** its link is followed, **Then** exactly the 14 battles counted are listed, newest
   first.
2. **Given** a listed battle, **When** it is shown, **Then** it has its UK time, mode, result, crowns and both decks, and no
   opponent's name or tag.
3. **Given** a battle whose opponent's tag was deleted after 90 days, **When** it is listed, **Then** it appears like any
   other, and every figure is the same as before the deletion.

---

### User Story 4 - Check my deck's make-up (Priority: P2)

As the owner, I want a coverage checklist and an elixir comparison for each deck, so that I can spot a gap before I lose
to it.

**Why this priority**: It works from the first battle with a deck, but explains less than real results do.

**Independent Test**: Check hand-made decks that pass and fail each item, and run the top-deck job over fixtures with known
averages.

**Acceptance Scenarios**:

1. **Given** a deck with 1 card that hits air, **When** its checklist shows, **Then** air defence is marked as a gap, "1 of
   2".
2. **Given** a deck with 1 small spell and no other spell, **When** its checklist shows, **Then** the small spell passes and
   "big spell or second spell" is a gap.
3. **Given** a deck with 2 small spells, **When** its checklist shows, **Then** both spell items pass.
4. **Given** a deck with no building, **When** its checklist shows, **Then** building is marked optional, not as a gap.
5. **Given** a Hog Rider deck averaging 2.6 elixir and 12 sampled Hog Rider decks averaging 3.1, **When** it is shown,
   **Then** it says 2.6 against 3.1, with n=12 top-player decks.
6. **Given** no sampled deck uses the deck's win condition, **When** it is shown, **Then** the deck's own average shows with
   "no top-player decks to compare".

---

### User Story 5 - See whether levels or timing are the problem (Priority: P2)

As the owner, I want to see my level gap and time pattern, so that I can tell a deck problem from an upgrade or tilt
problem.

**Why this priority**: It rules out other causes, but needs larger samples.

**Independent Test**: Load the screen over hand-made battles with known levels and times, including both clock changes.

**Acceptance Scenarios**:

1. **Given** 9 battles, **When** the screen opens, **Then** no level gap shows; with a 10th, it does, with n=10.
2. **Given** 10 battles, 6 under-levelled with 2 wins and 4 over-levelled with 3 wins, **When** the level gap shows,
   **Then** it shows 2 wins and 4 losses (n=6) and 3 wins and 1 loss (n=4).
3. **Given** battles in which the owner's average level is 0.5 lower, 0.375 lower, equal, 0.375 higher and 0.5 higher than the
   opponent's, **When** the level gap is worked out, **Then** the first is under-levelled, the last is over-levelled and the
   other three are even.
4. **Given** 19 battles, **When** the screen opens, **Then** no time pattern shows; with a 20th, it does, with n=20.
5. **Given** 20 battles, 6 of them between 20:00 and 21:00 UK time and 2 between 08:00 and 09:00, **When** the time pattern
   shows, **Then** the 20:00 hour has a win rate with n=6 and the 08:00 hour has none.
6. **Given** 3 losses in a row and a fourth battle 10 minutes later, **When** the tilt detector is worked out, **Then** the
   fourth battle counts. **Given** the fourth battle is 31 minutes later, **Then** it does not.

---

### User Story 6 - Get plain suggestions (Priority: P2)

As the owner, I want two or three plain-English suggestions for a deck, so that I know what to try next.

**Why this priority**: It turns the numbers into something to do, but depends on every check above.

**Independent Test**: Give the rules hand-made results that fire each check, and compare each sentence with the expected text.

**Acceptance Scenarios**:

1. **Given** a deck with one air-targeting card, 50% of battles lost overall and 7 of 10 lost against Balloon, **When**
   suggestions show, **Then** one says so with n=10, names a swap chosen by FR-016, and links to those 10 battles.
2. **Given** the same deck with 3 battles against Balloon, **When** suggestions show, **Then** the air-defence gap is named
   but no Balloon rate is.
3. **Given** the same stored data, **When** suggestions are worked out twice, **Then** the text is identical.
4. **Given** five checks fire, **When** suggestions show, **Then** the first three in FR-013's order are shown.
5. **Given** no check fires, **When** the panel shows, **Then** it says no weakness was found and how many battles were
   checked.

---

### Edge Cases

- **No battles yet**: every panel says how many battles it needs; none shows zero as if it were a measured rate.
- **A deck with fewer or more than 8 cards** (some special modes): the battle is not counted, except in the time pattern.
- **Every battle lost, or every battle won**: no card can be above the overall loss rate, so the list says so.
- **Two cards tie**: the one in more battles comes first, then the one with the lower card ID.
- **An opponent deck has no win condition on the list**: it is grouped as "no listed win condition", with the same minimum.
- **The owner's deck has no win condition**: the checklist shows the gap, and there is no elixir comparison.
- **The owner's deck has two win conditions**: one elixir comparison shows for each.
- **A card has no fixed elixir cost** (such as Mirror) or its cost is not stored yet: it is left out of the average, and the
  screen says so.
- **A card's name is not stored yet**: it shows as "unknown card", never as another card.
- **A card's elixir cost changes**: averages use today's cost, for old battles too.
- **Clock changes**: hours are UK hours. The repeated hour in October counts as one hour of the day.
- **The top-deck job has stopped**: the last sample still shows, with its date and an "out of date" mark (FR-021).
- **A top player appears in both the UK and global lists**: they are sampled once.
- **The phone is offline**: the screen says it can't load, and shows no saved figures as if they were current.

## Requirements _(mandatory)_

### Functional Requirements

**The screen**

- **FR-001**: The app MUST have a Deck doctor screen, designed for a phone first and reachable from the Today screen. It MUST
  show the configured player's (the owner's) figures, whoever is viewing.
- **FR-002**: The screen MUST list every deck the owner has played in a counted battle, most recently played first, each
  with its cards, its number of battles and its average elixir. Deck identity follows the playbook; card levels don't
  affect it.
- **FR-003**: The screen MUST offer an "All decks" view, which it opens on, and a view of each deck. Cards you lose to, archetype matchups and
  level gap MUST show in both. Win rate by mode, coverage, elixir and suggestions MUST show for each deck. The time pattern
  MUST show for all decks only.

**Counting**

- **FR-004**: Only battles the owner played, with one player and one 8-card deck on each side, MUST be counted; duels, 2v2
  and boat battles are excluded. The time pattern counts every battle the owner played. A win rate is wins divided by
  battles and a loss rate is losses divided by battles, so a draw counts as a battle but as neither a win nor a loss.
- **FR-005**: Figures MUST cover every stored battle that counts, and the screen MUST show the dates of the first and last.
- **FR-006**: Every claim MUST show its sample size n beside it, in the same sentence or cell. A claim below its minimum
  sample MUST NOT be shown anywhere, including in a suggestion or in the data sent to the screen. In its place the screen
  MUST say how many battles there are and how many are needed. The minimums are the playbook's:

  | Claim                                | Minimum sample                                    |
  | ------------------------------------ | ------------------------------------------------- |
  | Win rate, for a deck in a mode       | 5 battles with that deck in that mode             |
  | A card you lose to                   | 6 battles with the card in the opponent's deck    |
  | An archetype matchup                 | 4 battles against it                              |
  | Level gap                            | 10 battles                                        |
  | Time pattern                         | 20 battles; and 5 for any one rate in it (FR-012) |
  | Deck identity, coverage gaps, elixir | None ("Always"); n is still shown                 |
  | Suggestions                          | That of every figure the sentence uses            |

  For coverage gaps, n is the number of battles with the deck. For elixir, n is that and the number of top-player decks.

- **FR-007**: Each deck's win rate MUST be shown separately for ladder or Path of Legends, war, and other, using the mode
  stored with each battle.
- **FR-008**: Cards you lose to MUST show, for each card, the owner's loss rate with it in the opponent's deck and the overall
  loss rate in the same view, each with its n. Only cards above the overall rate are listed, furthest above first, at most 10. A card counts as the same card whatever its level or slot. Order MUST be decided before rounding; rates are shown as
  whole percentages.
- **FR-009**: Archetype matchups MUST show the owner's win rate against each win condition on the card-role list, lowest first.
- **FR-010**: Each deck MUST show the coverage checklist: at least 2 cards that hit air; 1 small spell; 1 big spell or a
  second spell of any size; a win condition; a tank killer; and a building, marked optional. Each item MUST say which of the
  deck's cards meet it.
- **FR-011**: The level gap MUST show the average difference between the owner's and the opponent's card levels, and wins,
  losses and draws, as counts with n, for battles where the owner was under-levelled, over-levelled and even. In each battle
  the average level of the owner's 8 cards is compared with that of the opponent's 8: 0.5 or more lower is under-levelled, 0.5
  or more higher is over-levelled, and anything between is even. The difference MUST NOT be rounded before it is compared.
  Levels MUST be compared so that cards of different rarities are on the same scale.
- **FR-012**: The time pattern MUST show win rates by hour of day in UK time; win rates by session length (1 to 3, 4 to 6,
  and 7 or more battles); and the tilt detector: the loss rate in battles played straight after 3 or more losses in a row in
  the same session, against the overall loss rate. A session ends when 30 minutes pass between two battle times. Each rate
  needs at least 5 battles of its own.

**Suggestions**

- **FR-013**: Each deck MUST show at most three suggestions, each a fixed template filled with figures and card names from the
  checks. No AI may write, choose or reword them. A check fires, in this order of priority, when:
  1. a coverage item other than the building is a gap;
  2. a card's loss rate is 10 or more percentage points above the overall rate;
  3. an archetype's loss rate is 10 or more percentage points above the overall rate;
  4. the owner's cards are on average 1 or more levels below opponents';
  5. the deck's average elixir is 0.5 or more away from the top-player average;
  6. the tilt detector's loss rate is 10 or more percentage points above the overall rate.

  Within a check, the largest difference comes first; coverage gaps come in FR-010's order. When the gap is air defence and
  a flying card or archetype also fires, the two MUST be joined in one suggestion. Suggestions 2 to 4 use the deck's own
  figures.

- **FR-014**: Card roles MUST come from one list kept in the repository and changed only by PR: win condition, hits air,
  flies, small spell, big spell, building and tank killer. A card may have several roles.
  - A small spell costs up to 3 elixir, and its damage kills Skeletons and Bats (81 hitpoints at level 11).
  - A big spell costs 4 or more elixir, and its damage kills a Musketeer or Wizard, or finishes a low tower.
  - Rage and Freeze have neither role, by name, because their damage is incidental.
- **FR-015**: A card missing from the list MUST be shown as "not classified". A deck holding one MUST NOT have a missing
  coverage item reported as a gap; the item says it can't be checked. While any stored card is missing from the list:
  - each daily `card-list-sync` run (F3 FR-016) MUST, after storing the cards, send one error-tracking warning per missing
    card, holding the card's name and no player data;
  - the "All decks" view MUST show how many cards are not classified yet, with their names.

  The repository MUST keep a fixture of the game's cards, and a test MUST fail when a card in it is missing from the list.

- **FR-016**: A suggestion for a coverage gap MUST name a swap when one exists by this rule:
  1. The card to add fills the missing role, is not in the deck, and is in the owner's latest profile snapshot. The one with
     the highest level is chosen.
  2. The card to remove is not a win condition, and removing it opens no other gap. The one closest in elixir to the card
     added is chosen.
  3. Ties go to the lower card ID. If either card can't be found, the suggestion names the gap without a swap.

  A swap MUST be worded as something to consider, never as a promise of better results.

**New data**

- **FR-017**: The daily card-list fetch that F3 defines (F3 FR-016) MUST also store each card's elixir cost, empty where the
  game gives none, updated when it changes. This adds one field to F3's card record and changes nothing else about it.
- **FR-018**: The system MUST sample top players' decks once a day, from a scheduled background job only: the first 50
  players of the UK Path of Legends ranking and the first 100 of the global one, each player once, in batches of at most 10
  game API calls. From each battle log it takes one deck: the player's own, from their latest Path of Legends battle with
  one 8-card deck. A log without one adds nothing.
- **FR-019**: Each sample MUST store only: the sample's date and time (UTC); the number of players read; and, for each win
  condition on the card-role list, its card ID, the number of sampled decks using it and their average elixir. While a
  sample is being collected, the same figures may be held per batch, with the batch's number, so that a repeated batch is not
  counted twice.
- **FR-020**: No sampled player's name, tag or deck, and no opponent of theirs, may be stored outside raw or quarantined
  responses, which are deleted after 30 days (FR-024). Their tags may be passed between the job's batches for at most 24
  hours.
- **FR-021**: A sample is complete when at least 90% of its players' logs were read. Only a complete sample is shown, and it
  replaces the one before, so only the latest is kept. An incomplete one is deleted when the next starts, and the run fails.
  A sample more than 48 hours old MUST be marked out of date.
- **FR-022**: The job MUST record each run with its start, end, outcome and error cause, and report failures to error tracking
  without secrets, tags or response bodies (F1 FR-013). It MUST have its own health check, whose address is held only as a
  Worker secret. It sends one success signal when a sample completes, and a failure signal when one doesn't (F1 FR-011):

  | Job              | Healthchecks check | Period | Grace | Alerts after | Worker secret            |
  | ---------------- | ------------------ | ------ | ----- | ------------ | ------------------------ |
  | Top-player decks | `top-deck-sample`  | 1 day  | 1 day | 48 hours     | `HC_TOP_DECK_SAMPLE_URL` |

  The elixir cost comes with F3's `card-list-sync` job and needs no new check.

**Evidence, data rules and notices**

- **FR-023**: Every claim and suggestion MUST link to the battles counted in it: exactly n battles, newest first, each with its
  battle time (UK), mode, result, crowns, and both decks with card levels. Coverage and elixir link to the battles with that
  deck. Top-player decks are shown as a count and a sample date only, as no battle of theirs is stored.
- **FR-024**: New fetches MUST follow F1's rules: through the single game API client (F1 FR-003), validated before anything is
  stored (F1 FR-004), raw responses kept 30 days for replay only (F1 FR-009, FR-010), and invalid responses quarantined for
  30 days (F1 FR-018). Replay MUST NOT replace a newer sample or elixir cost with an older one. Tests MUST use synthetic
  fixtures and MUST NOT call the real API.
- **FR-025**: F4 MUST store only the fields that FR-017, FR-019 and FR-022 list; any other field needs a change to this spec.
  Data no feature uses MUST NOT be stored. The deck doctor's own figures and suggestions are worked out from stored battles
  and are not stored.
- **FR-026**: Non-members' names MUST never be stored, and non-members' tags are deleted 90 days after storing (F1 FR-017). F4
  stores no player's name or tag. The screen, and any response it is built from, MUST NOT contain any player's name or tag,
  and no figure may depend on another player's tag, so the 90-day deletion changes nothing on the screen.
- **FR-027**: The screen MUST read only stored data; opening it MUST NOT call the game API. It MUST be authenticated like every
  other request (constitution X) and is read-only. Times are stored in UTC and shown in Europe/London.
- **FR-028**: The screen MUST carry the unofficial fan-content notice in its footer in every state (F3 FR-022), and its page
  title MUST NOT use Supercell's or the game's trademarks.

### Key Entities _(include if feature involves data)_

- **Deck** (worked out, not stored): 8 cards and which of them are in Evolution or Hero slots.
- **Claim** (worked out, not stored): One figure from one check, with its n and the battles behind it.
- **Card-role list** (kept in the repository): Each card's roles. No personal data.
- **Card** (F3, extended): Also holds the card's elixir cost.
- **Top-deck sample** (new): Date, players read, and per win condition a deck count and average elixir. Only the latest is
  kept. No personal data.
- **Battle and profile snapshot** (F1): Read, never changed, by this feature.
- **Sync run** (F1, F2): Also records the new job.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: For a set of hand-made battle logs covering every check, 100% of the figures shown match those worked out by
  hand, including at one battle below and exactly at each minimum sample.
- **SC-002**: No claim is ever shown below its minimum sample, and 100% of claims have n beside them.
- **SC-003**: For 100% of claims, the number of battles listed as evidence equals n.
- **SC-004**: The deck doctor gives the owner at least one evidence-backed insight they agree with (the vision's v1 success
  measure).
- **SC-005**: The screen loads in under 2 seconds on a mid-range phone, with 5,000 of the owner's battles stored.
- **SC-006**: The screen meets WCAG 2.2 AA with no violations found by the automated check, and needs no sideways scrolling
  on a screen 360 pixels wide.
- **SC-007**: At any time, outside raw or quarantined responses (which are themselves deleted after 30 days), F4's stored data
  holds no player's name, tag or individual deck.
- **SC-008**: When the top-deck job stops or keeps failing, the owner is alerted within 48 hours of its last success, in 100%
  of induced-failure tests.
- **SC-009**: With F4 added, the app still uses less than 50% of every free-tier daily limit. F4 adds about 152 game API calls
  a day (2 rankings and up to 150 battle logs).

## Assumptions

- F1 is running and its stored battles and profile snapshots are the source for every check. F4 changes none of their fields
  or schedules.
- F3's card list is built before F4 or with it; F4 needs its card names.
- Invited clanmates see the owner's figures, as F3 decided for the Today screen. A deck doctor per member would be a separate
  feature.
- F3's nemesis card and "cards you lose to" share one calculation, over different periods, so that they can't disagree on the
  rule (F3, Assumptions).
- Cards are shown by name, without images, as in F3.
- Small and big spells are told apart by the card-role list, not by a cost rule in the code.
- Tower troops are not part of a deck: the playbook's deck is 8 cards, and F1 doesn't store them.
- The owner creates the health check and its Worker secret (agents never handle secrets). The implementation adds the secret
  name to `docs/architecture/README.md` and the check to a runbook.
- The constitution's quality bars for deck-doctor code apply: at least 80% line coverage and a mutation score of at least 70%.
- AI-written summaries, and card usage and win rates among top players (F7), are outside F4.

## Notes for the plan

- F1 inferred from the spike how a battle marks Evolution and Hero slots (F1 research R9). Deck identity depends on it, so the
  plan checks it against stored battles.
- The plan checks that card levels from the API can be put on one scale across rarities using each card's stored maximum
  level.
- If working figures out on request can't meet SC-005 within free-tier limits, stored summaries would be needed. The playbook
  expects them, but they would be new stored fields, so that needs a change to FR-025 for the owner to decide.
