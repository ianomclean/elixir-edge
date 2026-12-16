# Feature Specification: Battle sync (F1)

**Feature Branch**: `claude/stoic-mccarthy-gtrgfe`

**Created**: 2026-12-16

**Status**: Draft

**Input**: Issue #37, "F1 Battle sync": "Poll my player profile every 30 minutes and my battle log every 15 minutes
through the API client. Store every battle once (de-duplicated by battle time and both players' tags), plus profile
snapshots. Keep raw JSON for 30 days. Ping Healthchecks after each successful run. Acceptance: no duplicate battles when
the same battle appears in several logs; a missed run is alerted within 2 hours."

## Clarifications

### Session 2026-12-16

Answered from issue #37, `docs/playbook.md` and `docs/product/` only.

- Q: Does one health check cover both the battle-log and profile fetches, and what does "missed run within 2 hours"
  measure from? → A: One battle-sync check, pinged once per scheduled run (playbook: "Healthchecks ping per cron");
  the alert fires when the owner's battles have not been synced for 2 hours since the last successful run (playbook,
  "Monitor and improve").
- Q: Which battles are stored, and how is the game mode recorded? → A: All battle types are stored; each is classified
  as ladder or Path of Legends, war, or other, the modes the deck doctor reports by (playbook, "How the deck doctor
  finds weaknesses").

These three could not be answered from those sources and were decided by the owner on the spec PR:

- Q: How should 2v2 battles be identified and stored? → A: By battle time plus all four players' tags,
  order-independent, so a 2v2 battle with a clanmate is still stored once. The tags go into the battle ID (FR-005).
- Q: How long are other players' names and tags kept in stored battles? → A: Revised after the security review on the
  spec PR. "Other players" means opponents and, in 2v2, the owner's teammate. Their names are never stored, and
  opponents' clan names and tags are never stored. Their tags are stored only for de-duplication and 2v2 identity, and
  are deleted 90 days after the battle is stored. Each battle has a permanent battle ID, an HMAC-SHA-256 of the battle time plus all players' tags sorted, keyed with the Worker secret `BATTLE_ID_KEY`, so
  de-duplication keeps working after the tags are gone and the ID can't be reversed by guessing tags without the key.
  FR-007 lists the only battle fields that may be stored.
- Q: Is the raw JSON of a response that fails validation kept for replay? → A: Yes: kept unparsed and quarantined for 30
  days. Only two things may read it: the replay job, which validates it again before storing anything; and the project
  owner, to make a test fixture with all player names and tags replaced. Allowed by constitution 1.1.0, principle IV.

## User Scenarios & Testing _(mandatory)_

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
   F2 also syncs clanmates' logs), **When** both logs are synced, **Then** the battle is stored once, with the same
   battle ID from either log.
5. **Given** a battle log response that fails validation, **When** the run processes it, **Then** no battles are stored
   from it, the raw response is quarantined, the run is recorded as failed, and previously stored battles are
   untouched.
6. **Given** a quarantined battle log and a schema fixed to accept it, **When** the quarantined response is replayed,
   **Then** its battles are stored once each, including battles that have since left the game's last-25 window.
7. **Given** a battle log containing a new 1v1 battle, **When** the battle is stored, **Then** its battle ID is the
   HMAC-SHA-256 of its battle time plus both players' tags sorted, keyed with `BATTLE_ID_KEY`; the opponent's tag is
   stored; and no player's name and no clan name or tag is stored. Every stored field is one that FR-007 lists.
8. **Given** a battle log containing a new 2v2 battle, **When** the battle is stored, **Then** its battle ID covers
   all four players' tags, the teammate's and both opponents' tags are stored, and none of their names and none of the
   opponents' clan names or tags are stored.
9. **Given** a battle stored more than 90 days ago, **When** retention clean-up has run, **Then** the battle holds no
   tag except the owner's, and its battle ID, decks, result and the rest of its fields are unchanged.
10. **Given** a battle stored more than 90 days ago whose other players' tags have been deleted, **When** a run reads a
    log that contains the same battle again, **Then** the battle is not stored a second time, and the deleted tags are
    not restored.
11. **Given** a stored battle and its battle time and players' tags, **When** an ID is computed from them without
    `BATTLE_ID_KEY` (a plain SHA-256, or an HMAC with any other key), **Then** it does not match the stored battle ID.
12. **Given** any run, successful or failed, **When** its logs and error reports are inspected, **Then** neither
    contains `BATTLE_ID_KEY`.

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
check only the older ones are gone; replay a kept raw response and check it produces the same stored records; check no
screen, API route or error report exposes a raw response.

**Acceptance Scenarios**:

1. **Given** a run that stored data, **When** it finishes, **Then** the raw response it was built from is kept with the
   time it was fetched.
2. **Given** raw responses older than 30 days, **When** retention clean-up runs, **Then** they are deleted, and the
   battles and snapshots built from them are kept.
3. **Given** a kept raw response, **When** it is replayed, **Then** no duplicate battles or snapshots are created.
4. **Given** a kept raw response, **When** anything other than the replay job tries to read it (any screen or API
   route, error tracking), **Then** it cannot: no screen or API route returns it and no error report includes it.
5. **Given** a quarantined response, **When** the owner exports it, **Then** the owner receives exactly that one
   response, unparsed, with its endpoint, tag, fetch time and validation issues, to make a test fixture with all
   player names and tags replaced.
6. **Given** a quarantined response, **When** an agent, any part of the app (its screens and its API), or error
   tracking tries to obtain it, **Then** none of them can read it: no screen or API route returns it, no agent or CI
   job has access to it, no test fixture or preview seed contains it, and no error report includes it.

---

### Edge Cases

- The same battle appears in many overlapping logs (successive polls): stored once (User Story 1).
- More than 25 battles are played between two runs: the older ones are lost. The run cannot detect this directly, but
  it records how many of the fetched battles were new; if all 25 are new, a possible gap is logged as a warning.
- The API returns HTTP 429: the client backs off and retries; if retries are exhausted the run fails (User Story 2).
- The API returns 403 (key or proxy IP problem) or a 5xx: the run fails and is reported.
- A response fails validation (for example after a game update changes data shapes): no battles or snapshots are
  stored from it, its raw JSON is quarantined (FR-018), and the run fails loudly rather than storing partial or guessed
  data.
- A response that fails validation is larger than the quarantine size limit: it is not kept; only its path, size and
  issue count are reported.
- A run overlaps the next scheduled run, or two runs process the same log at once: the result is still one copy of each
  battle.
- Battle types seen in the spike (ladder/Path of Legends, river race duels and PvP, boat battles, trail and others) are
  all stored; only the mode label differs.
- 2v2 battles: identified by battle time plus all four players' tags, in any order (FR-016); the teammate is treated
  like an opponent for names and tags (FR-017).
- Battle times are stored in UTC; the same battle must yield the same battle ID whichever log it came from, so the
  battle time and tags are normalised before the battle ID is computed (tags uppercase, letter O as zero).
- A battle whose other players' tags were deleted after 90 days appears again (for example in a clanmate's log under
  F2): it is matched by its battle ID and not stored again; the deleted tags are not restored (FR-006).
- `BATTLE_ID_KEY` is compromised or lost: it is replaced, and a one-off job recomputes the battle IDs of battles that
  still hold other players' tags, using the new key. Battles stored more than 90 days ago, whose tags are deleted, keep
  their old IDs: they can no longer appear in a 25-battle log in practice, so a new duplicate of them is not expected
  (FR-019).
- `BATTLE_ID_KEY` is not set: the run fails and is reported; no battle is stored without a battle ID.
- Profile fetch succeeds but battle log fetch fails in the same run, or the reverse: whatever validated successfully is
  stored, and the run as a whole counts as failed.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST fetch the owner's battle log every 15 minutes, from a scheduled background job only, never
  from a user request.
- **FR-002**: The system MUST fetch the owner's player profile every 30 minutes, from a scheduled background job only.
- **FR-003**: All game data MUST be fetched through the project's single game API client, which normalises tags, stays
  under 5 requests per second and backs off on HTTP 429.
- **FR-004**: Every response MUST be validated against its schema before anything derived from it is stored; a response
  that fails validation MUST NOT produce stored battles or snapshots. Its only permitted storage is quarantine
  (FR-018).
- **FR-005**: Each battle MUST be stored exactly once, identified by a battle ID: an HMAC-SHA-256 of the battle time
  plus the tags of all players in the battle, sorted, keyed with the Worker secret `BATTLE_ID_KEY` and computed when
  the battle is first stored. The battle ID MUST be permanent (never recomputed or changed, including after other
  players' tags are deleted), except by the one-off key-recovery job in FR-019, and MUST be the same whichever player's
  log the battle came from, so that F2's clanmate logs de-duplicate against the owner's.
- **FR-006**: Storing a battle that already exists MUST leave the stored battle unchanged and MUST NOT fail the run.
- **FR-007**: Battles of every type MUST be stored. For each battle the system MUST store only these fields; any other
  field needs a change to this spec:
  1. the battle ID (FR-005);
  2. the battle time (UTC) and the time the battle was stored (UTC);
  3. the battle type and game mode, as the API gives them, and a mode class of ladder or Path of Legends, war, or
     other;
  4. the owner's tag;
  5. the tags of the other players (opponents and, in 2v2, the owner's teammate), until deleted under FR-017;
  6. for each player, by role (owner, teammate, opponent): the cards played, with each card's level and its Evolution
     or Hero slot, and the starting trophies and trophy or Path of Legends change, where given;
  7. the crowns won by each side;
  8. the result from the owner's point of view (win, loss or draw).

  No player's name, and no clan name or tag, is stored.

- **FR-008**: Each profile sync MUST append a timestamped snapshot (UTC) holding at least trophies, best trophies, Path
  of Legends position, card levels and the current deck. Snapshots MUST never be modified after they are written.
- **FR-009**: The system MUST keep the raw response of every fetch it stores data from, with its fetch time, and MUST
  delete raw responses 30 days after fetch. Battles and snapshots built from them MUST be kept. Raw responses MUST be
  read only by the replay job, MUST NOT be shown in the app, and MUST NOT be sent to error tracking.
- **FR-010**: Replaying a kept raw response MUST produce the same stored battles and snapshots without duplicates.
- **FR-011**: After each successful run the system MUST send a success signal to the battle-sync health check; after a
  failed run it MUST send a failure signal. A failed signal MUST NOT change the run's outcome. With no health-check
  address configured, no signal is sent.
- **FR-012**: The health check MUST be configured so that the owner is alerted within 2 hours of the last successful
  run when no further successful run arrives.
- **FR-013**: Run failures MUST be reported to error tracking with the cause (status, path, validation issue count),
  and MUST NOT include the API key, `BATTLE_ID_KEY`, the health-check address or other secrets.
- **FR-014**: Each run MUST log how many battles it fetched and how many were new, and MUST warn when every fetched
  battle was new (a possible gap beyond the 25-battle window).
- **FR-015**: Tests MUST use recorded fixtures with synthetic names and tags; no test or CI job may call the real API.
- **FR-016**: 2v2 battles MUST be stored, with all four players' tags in the battle ID (FR-005), so that the same 2v2
  battle from any participant's log is stored once.
- **FR-017**: The names of other players (opponents and, in 2v2, the owner's teammate) MUST NOT be stored in battles
  or in any other table the app reads, and opponents' clan names and tags MUST NOT be stored. Other players' tags MUST
  be stored only for de-duplication and 2v2 identity, and MUST be deleted 90 days after the battle is stored; the
  battle ID keeps de-duplication working after that. Raw and quarantined responses still contain names and tags until
  they are deleted after 30 days (FR-009, FR-018).
- **FR-018**: A response that fails validation MUST be kept unparsed in a quarantine, separate from every table the app
  reads, with its endpoint, tag, fetch time and validation issues, up to 1 MB per response. Quarantined responses MUST
  be deleted 30 days after fetch. Only two things may read it: the replay job, which validates it again before storing
  anything; and the project owner, to make a test fixture with all player names and tags replaced. The owner MUST be
  able to export a single quarantined response for that purpose. A quarantined response MUST NOT be shown in the app,
  sent to error tracking, or given to an agent with names or tags intact (FR-004, FR-010). Allowed by constitution
  1.1.0, principle IV.
- **FR-019**: `BATTLE_ID_KEY` MUST be held only as a Worker secret. It MUST NOT be logged, sent to error tracking,
  stored in the database, or put in code, tests, fixtures, CI or the preview seed; tests and previews use a synthetic
  key. It has no scheduled rotation. If it is ever compromised or lost, the recovery path is: replace it, then run a
  one-off job that recomputes, with the new key, the battle IDs of battles that still hold other players' tags,
  leaving battles older than 90 days as they are. The recovery job is not built in F1.

### Key Entities _(include if feature involves data)_

- **Battle**: One game, stored once and kept indefinitely. Identity: a permanent battle ID, an HMAC-SHA-256 of the battle time plus all players' tags sorted, keyed with the Worker secret `BATTLE_ID_KEY`,
  computed when first stored. Holds only the fields FR-007 lists: times, type, mode, the owner's tag, each player's
  cards, levels and trophy change by role, crowns and result. Other players' tags (opponents and a 2v2 teammate) are
  held only for 90 days after the battle is stored. No player names and no clan names or tags are held.
- **Profile snapshot**: The owner's profile at a point in time: trophies, best trophies, Path of Legends position, card
  levels, current deck. Append-only, timestamped in UTC.
- **Raw response**: The unmodified response of one fetch, with what was fetched (endpoint and tag) and when. Kept 30
  days; read only by the replay job. Never shown in the app or sent to error tracking.
- **Quarantined response**: A raw response that failed validation, with its endpoint, tag, fetch time and validation
  issues. Kept 30 days; read only by the replay job and by the owner (to make a fixture). Never shown in the app.
- **Sync run**: One execution of the job: start and end time, outcome, battles fetched, battles new, error cause if
  failed. Recorded so failures are visible beyond the queue's 24-hour message retention.

## Success Criteria _(mandatory)_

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
- **SC-007**: At any time: no battle stored more than 91 days ago holds any tag except the owner's; no stored battle
  holds any player's name or any clan name or tag; and `BATTLE_ID_KEY` appears in no log, error report, database
  table or repository file.

## Assumptions

- Only the owner's player tag (the configured player tag) is synced in F1. Clanmates' battle logs, clan and river race
  data are F2.
- One scheduled run every 15 minutes fetches the battle log; every second run also fetches the profile. A run is
  successful only if every fetch in it succeeds and validates, and one battle-sync health check covers both, so a
  failing profile fetch is also alerted.
- Battles and profile snapshots of the owner are kept indefinitely; the vision says the app "keeps every battle from
  the day it's switched on".
- Where the playbook says battles are de-duplicated "by time and opponent", the issue and constitution say "battle time
  and both players' tags"; the constitution takes precedence and the two agree for 1v1 battles. The battle ID is computed from exactly
  those (all tags, for 2v2), so it follows constitution principle V.
- The health-check schedule and grace period are set by the owner in the monitoring service (period 15 minutes, grace
  chosen so the alert fires within 2 hours). This is a manual step outside the repository and is listed in the plan.
- When a game update breaks validation, the owner exports the quarantined response and replaces all player names and
  tags before it becomes a fixture; only then may an agent use it.
- Without `BATTLE_ID_KEY`, the battle ID can't be reversed by guessing tags. Whoever holds the key still could, so the
  ID remains pseudonymised (not anonymous) personal data; it is read by nothing that displays it and deleted with the
  battle.
- The owner creates `BATTLE_ID_KEY` as a Wrangler secret before battle sync is switched on (agents never handle
  secrets), keeps a copy of it in a password manager, and the implementation adds it to the secrets list in
  `docs/architecture/README.md`.
- If a compromised key is replaced, battles older than 90 days keep IDs made with the old key. Whoever holds the old
  key could still test guessed tags against those IDs; this residual risk is accepted.
- Deleting other players' tags 90 days after a battle is stored applies ADR-0003's 90-day bound (and constitution XII)
  to opponents and teammates who were never clan members.
- Error tracking gets only the path and issue count of a validation failure, never the response body.
- Alerts on API error rates (429/5xx above 5% for an hour, 403 at once) and free-tier headroom are monitoring
  features described in the playbook, outside F1's acceptance criteria.
- No screen is part of F1; it produces stored data for later features.
