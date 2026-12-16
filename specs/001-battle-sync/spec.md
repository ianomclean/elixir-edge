# Feature Specification: Battle sync (F1)

**Feature Branch**: `claude/stoic-mccarthy-gtrgfe`

**Created**: 2026-12-16

**Status**: Draft

**Input**: Issue #37, "F1 Battle sync": "Poll my player profile every 30 minutes and my battle log every 15 minutes
through the API client. Store every battle once (de-duplicated by battle time and both players' tags), plus profile
snapshots. Keep raw JSON for 30 days. Ping Healthchecks after each successful run. Acceptance: no duplicate battles when
the same battle appears in several logs; a missed run is alerted within 2 hours."

## Open questions for the owner

These could not be answered from issue #37, `docs/Playbook.md` or `docs/product/`. Each has a provisional default so
planning can start; please confirm or change it before the spec is approved.

1. **How should 2v2 battles be identified and stored?** (FR-016) The rule "battle time and both players' tags" assumes
   two players; a 2v2 battle has four. Options: (a) time plus all four tags, order-independent; (b) time plus the
   owner's team's tags; (c) don't store 2v2 battles in v1. *Provisional default: (a), so a 2v2 battle with a clanmate
   is still stored once.*
2. **How long are opponents' names and tags kept in stored battles?** (FR-017) The 90-day deletion rule covers people
   who leave the clan; opponents were never members, and the docs only say the app "keeps only what it needs".
   Options: (a) as long as the battle; (b) name and tag removed after 90 days, the rest of the battle kept; (c) tag
   only, never the name. *Provisional default: (a) for v1, recorded as a privacy decision for the owner.*
3. **Should the raw JSON of a response that fails validation be kept for replay?** (FR-004, FR-009) The playbook's risk
   table relies on raw JSON "kept 30 days for replay" when a game update changes data shapes, which is exactly when
   validation fails; the constitution (IV) says every response is validated before it is stored. Options: (a) store
   nothing from an invalid response; (b) keep the invalid raw response only, for 30 days, quarantined so nothing reads
   it except a replay after the schema is fixed. *Provisional default: (a), the constitution's reading, until the owner
   decides.*

## Clarifications

### Session 2026-12-16

Answered from issue #37, `docs/Playbook.md` and `docs/product/` only.

- Q: Does one health check cover both the battle-log and profile fetches, and what does "missed run within 2 hours"
  measure from? → A: One battle-sync check, pinged once per scheduled run (playbook: "Healthchecks ping per cron");
  the alert fires when the owner's battles have not been synced for 2 hours since the last successful run (playbook,
  "Monitor and improve").
- Q: Which battles are stored, and how is the game mode recorded? → A: All battle types are stored; each is classified
  as ladder or Path of Legends, war, or other, the modes the deck doctor reports by (playbook, "How the deck doctor
  finds weaknesses").
- Q: How should 2v2 battles be identified? → A: Not answerable from the sources; Open Question 1.
- Q: How long are opponents' details kept? → A: Not answerable from the sources; Open Question 2.
- Q: Is raw JSON kept for a response that fails validation? → A: Not answerable from the sources (they conflict with
  the constitution); Open Question 3.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every battle I play is kept (Priority: P1)

As the owner, I want every battle I play to be stored once, from the day sync is switched on, so that later screens
(Today, Deck doctor, Fun layer) can work from my full history rather than the game's last-25 window.

**Why this priority**: The game only shows the last 25 battles. Anything not stored in time is lost for good, and every
later feature depends on this history. This is the reason F1 is built and switched on first.

**Independent Test**: Run the battle sync job against recorded fixtures of successive battle logs that overlap, then
check the stored battles: each battle appears exactly once, with all its details, and no battle from any log is missing.

**Acceptance Scenarios**:

1. **Given** no battles are stored, **When** a battle sync run reads a battle log of 25 battles, **Then** 25 battles are
   stored.
2. **Given** a battle is already stored, **When** a later run reads a log that contains the same battle again,
   **Then** the battle is not stored a second time and the stored copy is unchanged.
3. **Given** two successive logs overlap by 20 battles and the second has 5 new battles, **When** both are synced,
   **Then** exactly 30 distinct battles are stored.
4. **Given** the same battle appears in two different players' logs (for example a battle between two clanmates, once
   F2 also syncs clanmates' logs), **When** both logs are synced, **Then** the battle is stored once.
5. **Given** a battle log response that fails validation, **When** the run processes it, **Then** nothing from that
   response is stored, the run is recorded as failed, and previously stored battles are untouched.

---

### User Story 2 - I'm told when sync stops (Priority: P1)

As the owner, I want to be alerted within 2 hours when battle sync stops running or keeps failing, so I can fix it
before battles fall out of the 25-battle window.

**Why this priority**: A silent sync failure loses data permanently. The alert is part of the issue's acceptance
criteria.

**Independent Test**: Run the job with a successful and with a failing fixture and observe the success and failure
signals sent to the monitoring service (a test double). Separately, confirm the check is configured so that a missing
signal raises an alert within 2 hours.

**Acceptance Scenarios**:

1. **Given** a run completes successfully, **When** it finishes, **Then** a success signal is sent to the battle-sync
   health check.
2. **Given** a run fails (API error, rate-limit retries exhausted, validation failure or storage error), **When** it
   finishes, **Then** a failure signal is sent to the health check, no success signal is sent, and the error is reported
   to error tracking.
3. **Given** no successful run has happened for 2 hours, **When** the 2 hours pass, **Then** the owner has been alerted.
4. **Given** no health-check address is configured (preview or local), **When** a run finishes, **Then** no signal is
   sent and the run's result is unaffected.

---

### User Story 3 - My profile is tracked over time (Priority: P2)

As the owner, I want a snapshot of my player profile every 30 minutes, so that later screens can chart trophies, Path of
Legends progress, card levels and my current deck over time.

**Why this priority**: Profile history feeds trends and the Today screen's "since midnight" figures, but a missed
profile snapshot loses less than a missed battle, because the profile always reflects the present.

**Independent Test**: Run the profile sync against a recorded profile fixture twice, at two different times, and check
that two timestamped snapshots exist and the earlier one is unchanged.

**Acceptance Scenarios**:

1. **Given** a profile fixture, **When** a profile sync runs, **Then** a new snapshot is stored with the time it was
   taken (UTC) and the player's trophies, Path of Legends position, card levels and current deck.
2. **Given** a snapshot already exists, **When** another profile sync runs, **Then** a new snapshot is appended and
   earlier snapshots are never modified.

---

### User Story 4 - A parsing bug can be repaired from raw data (Priority: P3)

As the owner, I want the raw responses kept for 30 days, so that if a bug mis-parses data, the stored battles and
snapshots can be rebuilt from what the game actually returned.

**Why this priority**: A safety net for correctness; it is not seen day to day.

**Independent Test**: Store raw responses with timestamps older and newer than 30 days, run retention clean-up, and
check only the older ones are gone; replay a kept raw response and check it produces the same stored records.

**Acceptance Scenarios**:

1. **Given** a run that stored data, **When** it finishes, **Then** the raw response it was built from is kept with the
   time it was fetched.
2. **Given** raw responses older than 30 days, **When** retention clean-up runs, **Then** they are deleted, and the
   battles and snapshots built from them are kept.
3. **Given** a kept raw response, **When** it is replayed, **Then** no duplicate battles or snapshots are created.

---

### Edge Cases

- The same battle appears in many overlapping logs (successive polls): stored once (User Story 1).
- More than 25 battles are played between two runs: the older ones are lost. The run cannot detect this directly, but
  it records how many of the fetched battles were new; if all 25 are new, a possible gap is logged as a warning.
- The API returns HTTP 429: the client backs off and retries; if retries are exhausted the run fails (User Story 2).
- The API returns 403 (key or proxy IP problem) or a 5xx: the run fails and is reported.
- A response fails validation (for example after a game update changes data shapes): nothing from that response is
  stored, and the run fails loudly rather than storing partial or guessed data.
- A run overlaps the next scheduled run, or two runs process the same log at once: the result is still one copy of each
  battle.
- Battle types seen in the spike (ladder/Path of Legends, river race duels and PvP, boat battles, trail and others) are
  all stored; only the mode label differs.
- Battles with more than two players (2v2): see Open Question 1.
- A response fails validation: whether its raw JSON is kept is Open Question 3.
- Battle times are stored in UTC; the same battle must yield the same identity whichever log it came from.
- Profile fetch succeeds but battle log fetch fails in the same run, or the reverse: whatever validated successfully is
  stored, and the run as a whole counts as failed.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST fetch the owner's battle log every 15 minutes, from a scheduled background job only, never
  from a user request.
- **FR-002**: The system MUST fetch the owner's player profile every 30 minutes, from a scheduled background job only.
- **FR-003**: All game data MUST be fetched through the project's single game API client, which normalises tags, stays
  under 5 requests per second and backs off on HTTP 429.
- **FR-004**: Every response MUST be validated against its schema before anything derived from it is stored; a response
  that fails validation MUST NOT produce stored battles or snapshots.
- **FR-005**: Each battle MUST be stored exactly once, identified by its battle time and the tags of both players. The
  identity MUST be the same whichever player's log the battle came from (the order of the two tags does not matter), so
  that F2's clanmate logs de-duplicate against the owner's.
- **FR-006**: Storing a battle that already exists MUST leave the stored battle unchanged and MUST NOT fail the run.
- **FR-007**: For each battle the system MUST store at least: battle time (UTC), battle type and game mode, both sides'
  player tags and names, each side's 8 cards with levels (including Evolution or Hero slots), crowns, trophy or
  Path of Legends change where given, the result from the owner's point of view, and a mode class of ladder or Path of
  Legends, war, or other. Battles of every type are stored.
- **FR-008**: Each profile sync MUST append a timestamped snapshot (UTC) holding at least trophies, best trophies, Path
  of Legends position, card levels and the current deck. Snapshots MUST never be modified after they are written.
- **FR-009**: The system MUST keep the raw response of every fetch it stores data from, with its fetch time, and MUST
  delete raw responses 30 days after fetch. Battles and snapshots built from them MUST be kept.
- **FR-010**: Replaying a kept raw response MUST produce the same stored battles and snapshots without duplicates.
- **FR-011**: After each successful run the system MUST send a success signal to the battle-sync health check; after a
  failed run it MUST send a failure signal. A failed signal MUST NOT change the run's outcome. With no health-check
  address configured, no signal is sent.
- **FR-012**: The health check MUST be configured so that the owner is alerted within 2 hours of the last successful
  run when no further successful run arrives.
- **FR-013**: Run failures MUST be reported to error tracking with the cause (status, path, validation issue count),
  and MUST NOT include the API key, the health-check address or other secrets.
- **FR-014**: Each run MUST log how many battles it fetched and how many were new, and MUST warn when every fetched
  battle was new (a possible gap beyond the 25-battle window).
- **FR-015**: Tests MUST use recorded fixtures with synthetic names and tags; no test or CI job may call the real API.
- **FR-016**: 2v2 battles MUST be [NEEDS CLARIFICATION: identified and stored how? See Open Question 1.]
- **FR-017**: Opponents' names and tags in stored battles MUST be retained for [NEEDS CLARIFICATION: how long? See
  Open Question 2.]

### Key Entities *(include if feature involves data)*

- **Battle**: One game, stored once. Identity: battle time plus both players' tags (order-independent). Holds type,
  mode, both sides' decks and card levels, crowns, trophy changes and result. Kept indefinitely (see FR-017 for
  opponent details).
- **Profile snapshot**: The owner's profile at a point in time: trophies, best trophies, Path of Legends position, card
  levels, current deck. Append-only, timestamped in UTC.
- **Raw response**: The unmodified response of one fetch, with what was fetched (endpoint and tag) and when. Kept 30
  days for replay.
- **Sync run**: One execution of the job: start and end time, outcome, battles fetched, battles new, error cause if
  failed. Recorded so failures are visible beyond the queue's 24-hour message retention.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Over 14 consecutive days of normal running, no battle played by the owner is missing from storage
  (checked against the game's in-app battle history at intervals). This is the vision's v1 success measure.
- **SC-002**: Zero duplicate battles after syncing any set of overlapping logs, including the same log twice and the
  same battle from two players' logs.
- **SC-003**: When sync stops or every run fails, the owner is alerted within 2 hours of the last successful run, in
  100% of induced-failure tests.
- **SC-004**: At least 46 of 48 profile snapshots expected per day are stored on a normal day (runs are allowed to
  miss occasionally, not systematically).
- **SC-005**: No raw response older than 31 days exists at any time.
- **SC-006**: The sync uses less than 50% of any free-tier daily limit (outbound calls per run, queue operations, rows
  written); at this cadence roughly 144 game API calls a day.

## Assumptions

- Only the owner's player tag (the configured player tag) is synced in F1. Clanmates' battle logs, clan and river race
  data are F2.
- One scheduled run every 15 minutes fetches the battle log; every second run also fetches the profile. A run is
  successful only if every fetch in it succeeds and validates, and one battle-sync health check covers both, so a
  failing profile fetch is also alerted.
- Battles and profile snapshots of the owner are kept indefinitely; the vision says the app "keeps every battle from
  the day it's switched on".
- Where the playbook says battles are de-duplicated "by time and opponent", the issue and constitution say "battle time
  and both players' tags"; the constitution takes precedence and the two agree for 1v1 battles.
- The health-check schedule and grace period are set by the owner in the monitoring service (period 15 minutes, grace
  chosen so the alert fires within 2 hours). This is a manual step outside the repository and is listed in the plan.
- A response that fails validation is not stored, even as raw JSON (provisional, Open Question 3). The failure details
  (path and issue count) go to error tracking instead.
- Alerts on API error rates (429/5xx above 5% for an hour, 403 at once) and free-tier headroom are monitoring
  features described in the playbook, outside F1's acceptance criteria.
- No screen is part of F1; it produces stored data for later features.
