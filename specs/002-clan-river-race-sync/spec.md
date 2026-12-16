# Feature Specification: Clan and river race sync (F2)

**Feature Branch**: `claude/loving-lovelace-hp5opc`

**Created**: 2026-12-16

**Status**: Ready

**Input**: Issue #61, "F2 Clan and river race sync": "Poll clan profile and members every 30 minutes, the current river
race every 15 minutes on war days and hourly otherwise, the race log daily, and each member's battle log every 2 hours
in jobs of 10 players. Delete non-members' data 90 days after they leave."

## Clarifications

### Session 2026-12-16

Answered from issue #61, `docs/playbook.md`, `docs/product/`, the constitution and the F1 spec's data-minimisation rules
only.

- Q: Which fields of the clan profile and member list are stored? → A: Only those a v1 screen uses. Clan: name, tag,
  clan score, clan war trophies, member count (Today's clan rank and the Rankings screen; playbook "Clan profile and
  members"). Members: tag, name, role, trophies, donations this week, last seen (Clan screen columns; playbook "Trophies,
  donations, role, last seen"). Nothing else (FR-003, FR-004).
- Q: What is kept about the other four clans in a river race? → A: Clan-level figures only: name, tag, fame, decks used
  today and finish time, for the River race screen's "your clan against the other four: fame, decks remaining, projected
  finish". Their members' names, tags and per-member figures are never stored (FR-008).
- Q: Whose per-member race figures are stored? → A: Only the synced clan's participants: tag, fame, decks used today
  and decks used this race, for "war decks used today and this race" (F5), "war decks left today" (F3) and the war-hero
  badge (F8, "all 4 decks used every day of a race"). Names come from the member list, never from race data (FR-007).
- Q: When does a member count as having left, and what is deleted 90 days later? → A: A member has left when they are
  missing from a successful, validated member list; the leave time is that fetch's time. 90 days later every record
  about them is deleted or stripped of their tag and name (FR-013, FR-014; constitution XII, vision "What it will never
  do").
- Q: Is the owner fetched again in the member battle-log jobs? → A: No: F1 already fetches the owner's log every 15
  minutes; the owner's battles reach storage through F1 and are de-duplicated by battle ID either way (FR-010).
- Q: How long are clanmates' tags kept in stored battles? → A: While they are a member, and until 90 days after they
  leave (constitution XII). Players who were never members keep F1's rule: tag deleted 90 days after the battle is
  stored (F1 FR-017). A departed member's battle that involved neither the owner, a current clan member nor a former
  member still within their 90 days is deleted whole (FR-012, FR-014).
- Q: What does "jobs of 10 players" mean for the free-tier limits? → A: Each job is one queue message making at most 10
  game API calls (one battle log per player), well under the 50 outbound calls a run may make (playbook, "Staying inside
  free limits"). The clan-and-members fetch (2 calls), the race fetch and the race-log fetch are each one job (FR-010).
- Q: May the client reuse a recent response instead of calling the API again? → A: Yes: the client caches each response
  for at least its polling interval (playbook, "Staying inside free limits"), so a retried or overlapping job within
  the interval makes no extra call (FR-001).

These six could not be answered from those sources. The owner accepted the suggested defaults on the spec PR, with the
additions noted:

- Q: Which clan is synced? → A: A configured clan tag, set by the owner like the configured player tag. If the owner is
  not in the member list, a warning is logged and the sync carries on (FR-002).
- Q: How is "war day" decided for the river race cadence? → A: From the race period in the latest stored race
  snapshot: a war or colosseum day means every 15 minutes, a training day hourly. With no snapshot from the last 2
  hours, it is treated as a war day (FR-006).
- Q: Which fields of clanmates' battles are stored? → A: Exactly F1's battle field list (F1 FR-007), with the changes
  in FR-011 so a battle the owner did not play can be stored; no names. Added by the owner: a clanmate's stored battles
  are deleted with the rest of their data 90 days after they leave the clan, and opponents in clanmates' battles follow
  F1's rule: no names, tags deleted 90 days after the battle is stored (FR-011, FR-012, FR-014).
- Q: What is kept from the race log? → A: Per finished race, each of the five clans' finish rank, name, tag and fame,
  plus the clan's trophy change. No per-member participation (FR-009).
- Q: How is each member's Path of Legends obtained, given the member list does not include it? → A: F2 does not fetch
  member profiles; F5's spec decides how to get it and adds the calls to the free-tier budget.
- Q: Which health checks and alert windows do the F2 jobs use? → A: One health check per F2 job, alerting when no
  successful run has arrived for twice the job's longest interval. Added by the owner: the clan and members job reuses
  the existing clan-sync check and its `HC_CLAN_SYNC_URL` secret; each check's name, period, grace and Worker secret
  are listed in one table (FR-016).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - The clan's war is tracked live (Priority: P1)

As the owner, I want the current river race fetched every 15 minutes on war days and hourly otherwise, so that the
Today and River race screens can show war decks left, the clan's position and how each clan is doing.

**Why this priority**: War days are time-bound: decks not used by the end of the day are lost, and the race standings
change through the day. Today's "war decks left" and "clan position" depend on it.

**Independent Test**: Run the river race sync against recorded fixtures of a training day and a war day, check the
stored race snapshot holds the clan-level figures for all five clans and the per-member figures for the synced clan
only, and check that the next run is scheduled 15 minutes later on a war day and an hour later otherwise.

**Acceptance Scenarios**:

1. **Given** a war-day race fixture, **When** the river race sync runs, **Then** a timestamped snapshot is appended
   holding the race period, and for each of the five clans its name, tag, fame, decks used today and finish time where
   given.
2. **Given** the same fixture, **When** it is stored, **Then** for each participant of the synced clan only, their tag,
   fame, decks used today and decks used this race are stored; no other clan's participant tags, names or figures are
   stored, and no participant name is stored.
3. **Given** the latest stored snapshot shows a war or colosseum day, **When** the schedule is next evaluated, **Then**
   the race is fetched every 15 minutes; **given** it shows a training day, **Then** it is fetched hourly.
4. **Given** no race snapshot has been stored in the last 2 hours, **When** the schedule is evaluated, **Then** the race
   is fetched as on a war day.
5. **Given** a race response that fails validation, **When** it is processed, **Then** nothing derived from it is
   stored, it is quarantined as in F1, and the run fails and is reported.

---

### User Story 2 - Clan and member stats are kept over time (Priority: P1)

As the owner, I want the clan profile and member list fetched every 30 minutes, so that the Clan screen can compare me
with my clanmates and trends can be charted.

**Why this priority**: The Clan screen and the "rival" and percentile features depend on it, and the member list is
how the app knows who is a member, which drives the 90-day deletion.

**Independent Test**: Run the clan sync against two member-list fixtures taken at different times and check that a
clan snapshot and one member snapshot per member were appended each time, earlier snapshots are unchanged, and only
the listed fields are stored.

**Acceptance Scenarios**:

1. **Given** clan and member-list fixtures, **When** the clan sync runs, **Then** a clan snapshot is appended with name,
   tag, clan score, clan war trophies and member count, and one member snapshot per member with tag, role, trophies,
   donations this week and last seen, all stamped with the fetch time in UTC.
2. **Given** a member's name in the member list, **When** it is stored, **Then** it is stored once on the member's
   record (updated if it changes), never in snapshots, battles or race data.
3. **Given** earlier snapshots, **When** another sync runs, **Then** new snapshots are appended and earlier ones are
   never modified.
4. **Given** a player appears in the member list for the first time, **When** the sync runs, **Then** they are
   recorded as a member from that fetch's time.
5. **Given** either the clan or the member-list response fails validation, **When** the run processes it, **Then**
   nothing is derived from the failed response, it is quarantined, the run fails, and no member is marked as having
   left because of it.

---

### User Story 3 - A non-member's data is deleted 90 days after they leave (Priority: P1)

As the owner, I want a player's data deleted 90 days after they leave the clan, so that the app keeps its promise to
my clanmates and stays within UK GDPR data minimisation.

**Why this priority**: A constitution principle (XII) and a vision "will never do"; it is in the issue.

**Independent Test**: Store a member's records, sync a member list without them, advance the clock 89 and then 91
days, run retention each time, and check the data is still there at 89 days and gone at 91.

**Acceptance Scenarios**:

1. **Given** a member missing from a successful member list, **When** the sync runs, **Then** they are recorded as
   having left at that fetch's time, and their data is kept for now.
2. **Given** a player who left more than 90 days ago, **When** retention runs, **Then** their member record (name and
   tag), member snapshots and race participation records are deleted.
3. **Given** the same player, **When** retention runs, **Then** their stored battles are deleted, except battles that
   the owner, a current clan member or a former member still within their 90 days also played: those keep all their
   fields except the departed player's tag. A battle against a player who was never a member is deleted whole, even
   if that opponent's tag is still within F1's 90-day window.
4. **Given** a player who left and rejoins within 90 days, **When** the next member list containing them is synced,
   **Then** the pending deletion is cancelled and their data is kept.
5. **Given** a player whose data was deleted rejoins, **When** they are synced, **Then** they are treated as a new
   member and nothing deleted is restored.
6. **Given** the owner, **When** the owner is missing from the member list, **Then** none of the owner's own data is
   ever scheduled for deletion.
7. **Given** the previous successful member list had 40 members, **When** a valid member list that is empty or has
   fewer than 20 members is synced, **Then** nobody is marked as having left, and the run fails and is reported.
8. **Given** a member still on the member list whose `lastSeen` is more than 90 days old, **When** the sync runs,
   **Then** they are recorded as having left at that fetch's time, and their data is deleted 90 days later as in
   scenario 2.
9. **Given** raw and quarantined responses fetched more than 30 days ago, **When** retention runs, **Then** none of
   them exists any longer, so no player's data survives in them beyond 30 days (FR-015).

---

### User Story 4 - Clanmates' battles are kept (Priority: P2)

As the owner, I want each clanmate's battle log fetched every 2 hours, in jobs of 10 players, so that clan comparisons
and later features have their battles too, each stored once.

**Why this priority**: Feeds clan comparisons and the meta, but nothing in v1 is lost permanently if a run is missed
for a few hours, unless a clanmate plays more than 25 battles in that time.

**Independent Test**: Run the member battle sync against fixtures for 23 synthetic members, check it was split into
3 jobs of at most 10 players, that each battle is stored once (including a battle between two members and one
already stored by F1), and that only the listed fields are stored.

**Acceptance Scenarios**:

1. **Given** 23 current members besides the owner, **When** the 2-hourly member battle sync runs, **Then** their logs
   are fetched in 3 jobs of at most 10 players each, and the owner's log is not fetched again.
2. **Given** a battle between two clanmates, **When** both logs are synced, **Then** it is stored once with the same
   battle ID as F1 computes.
3. **Given** a battle the owner played against a clanmate, already stored by F1, **When** the clanmate's log is
   synced, **Then** the battle is not stored again and the stored copy is unchanged.
4. **Given** a new battle from a clanmate's log, **When** it is stored, **Then** only the fields FR-011 lists are
   stored and no player's name and no clan name or tag is stored.
5. **Given** one player's log fails (an API error or failed validation), **When** the job runs, **Then** the other
   players in the job are still synced, the failed log is quarantined if invalid, and the job counts as failed.

---

### User Story 5 - Race history is kept (Priority: P3)

As the owner, I want the race log fetched daily, so that the River race screen can show the clan's finish positions
over time.

**Why this priority**: History is useful but not time-critical; the log covers several past races, so a missed day
loses nothing.

**Independent Test**: Sync the same race-log fixture twice and a later one that adds a race, and check each finished
race is stored once with the five clans' finishing figures.

**Acceptance Scenarios**:

1. **Given** a race-log fixture, **When** the daily sync runs, **Then** for each finished race not already stored, its
   season and section, finish time, the clan's trophy change, and each of the five clans' finish rank, name, tag and
   fame are stored.
2. **Given** a race already stored, **When** a later log includes it again, **Then** it is not stored again.
3. **Given** the race log's per-member participation, **When** it is processed, **Then** none of it is stored.

---

### Edge Cases

- A member-list response is valid but empty, or has fewer than half as many members as the previous successful list
  (for example a game-side glitch): nobody is marked as having left, and the run fails and is reported (FR-013).
- A player leaves and rejoins several times within 90 days: each rejoin cancels the pending deletion; the 90 days run
  from the latest leave.
- A clanmate plays more than 25 battles between two member syncs: older battles are lost; the run logs a possible gap
  when every fetched battle for a player was new, as in F1.
- A battle between two clanmates where one has left more than 90 days ago: the battle is kept with the departed
  player's tag removed, because a current member is in it.
- A battle whose players include the owner and a former member: kept; only the former member's tag is removed.
- The owner leaves the clan or the configured clan changes: the owner's own data is never deleted; members of the old
  clan are treated as having left.
- The river race period changes from training to war while the cadence is hourly: the next hourly fetch sees the war
  day and the cadence becomes 15 minutes, so at most one hour of war-day data is at the slower rate.
- The clan is not in a river race (no current race): the run stores nothing for the race, records the period as none,
  and succeeds.
- The API returns 429, 403 or a 5xx for any F2 fetch: handled as in F1 (backoff, then the run fails and is reported).
- More than 50 members are listed: impossible in the game today; the job split still handles any number, 10 per job.
- A clanmate's battle in which an opponent is a member of another clan: the opponent's clan name and tag are not stored
  (F1 FR-007).
- Two F2 jobs, or an F1 and an F2 job, store the same battle at the same time: stored once (F1 FR-006).

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: All F2 game data MUST be fetched through the project's single game API client, from scheduled background
  jobs only, under 5 requests per second with backoff on HTTP 429 (constitution III). Tests MUST use recorded fixtures
  with synthetic names and tags. A response MAY be reused from the client's cache for up to its polling interval
  instead of a new call.
- **FR-002**: The system MUST fetch the configured clan's profile and member list every 30 minutes.
- **FR-003**: Each clan sync MUST append a clan snapshot holding only: the fetch time (UTC), clan tag, clan name, clan
  score, clan war trophies and member count.
- **FR-004**: Each clan sync MUST append one member snapshot per listed member holding only: the fetch time (UTC), the
  member's tag, role, trophies, donations this week and last seen. Each member MUST have one member record holding
  only: tag, current name, the time first seen as a member, and the time they left (empty while a member). Names MUST
  NOT be stored anywhere else. Snapshots MUST never be modified after they are written.
- **FR-005**: The system MUST fetch the current river race every 15 minutes on war days and hourly otherwise.
- **FR-006**: Whether it is a war day MUST be decided from the race period in the latest stored race snapshot: war and
  colosseum days are war days, training days are not. With no snapshot from the last 2 hours, the system MUST treat it
  as a war day.
- **FR-007**: Each river race sync MUST append a race snapshot holding: the fetch time (UTC), the race period type and
  index, and for each synced-clan participant only their tag, fame, decks used today and decks used this race.
- **FR-008**: Each race snapshot MUST hold, for each clan in the race, only its tag, name, fame, decks used today
  (summed over its participants) and finish time where given. Other clans' participants' tags, names and per-member
  figures MUST NOT be stored.
- **FR-009**: The system MUST fetch the race log daily and store each finished race once, holding only: season and
  section, finish time, the synced clan's trophy change, and each clan's finish rank, tag, name and fame. Per-member
  participation in the race log MUST NOT be stored.
- **FR-010**: The system MUST fetch the battle log of every current member except the owner every 2 hours, in jobs of
  at most 10 players each (one job makes at most 10 game API calls). A failure for one player MUST NOT stop the others
  in the job.
- **FR-011**: Battles from clanmates' logs MUST be stored once each using F1's battle ID and storage rules (F1 FR-005,
  FR-006, FR-016), with only the fields F1 FR-007 lists, except: for a battle the owner did not play, the owner's tag
  and owner role are replaced by the tags of the clan members in it, and the result is recorded from the point of view
  of the clan member whose log it was first stored from; each side's crowns are stored either way. No player's name and
  no clan name or tag is stored in a battle. Opponents in clanmates' battles follow F1's rule (F1 FR-017): their names
  are never stored and their tags are deleted 90 days after the battle is stored.
- **FR-012**: A player's tag in a stored battle MUST be kept: always, for the owner; while they are a clan member and
  until 90 days after they leave, for a clan member; and until 90 days after the battle was stored, for a player who
  was never a member (F1 FR-017). Whichever of these ends latest applies.
- **FR-013**: A member MUST be recorded as having left at the fetch time of the first successful, validated member list
  that does not include them. A failed or invalid fetch MUST NOT mark anyone as having left. A member list that is
  empty, or has fewer than half as many members as the previous successful member list, MUST mark nobody as having
  left; the run MUST fail and be reported instead. A member whose `lastSeen` in the member list is more than 90 days
  old MUST be treated as having left, even if they are still on the list, from the fetch that first shows this. A
  member who appears again before their data is deleted MUST have their leave time cleared.
- **FR-014**: 90 days after a member left, retention MUST delete their member record, member snapshots, race
  participation records and stored battles, with the rest of their data. Only the owner, a current clan member, or a
  former member still within their 90 days can keep a departed member's battle: a battle one of them also played MUST
  instead be kept with only the departed player's tag removed. A player who was never a member never keeps one, even
  while their own tag is within F1's 90-day window, so such a battle is deleted whole. The owner's own data is never deleted by this rule.
  Deleted data MUST NOT be restored if the player rejoins.
- **FR-015**: F2 MUST follow F1's raw-response and quarantine rules (F1 FR-004, FR-009, FR-010, FR-018): validate every
  response before storing; keep raw responses 30 days for replay only; quarantine invalid responses for 30 days; never
  show either in the app or send them to error tracking. Replaying MUST NOT create duplicate snapshots, races or battles.
- **FR-016**: Each F2 job MUST send success and failure signals to its health check and report failures to error
  tracking as in F1 (F1 FR-011, FR-013), without secrets, response bodies, names or tags. Each check MUST alert the
  owner when no successful run has arrived for twice the job's longest interval (period plus grace below). The member
  battles run's jobs all signal the same check. Each check's address is held only as a Worker secret, as in F1.

  | Job              | Healthchecks check     | Period     | Grace      | Alerts after | Worker secret                 |
  | ---------------- | ---------------------- | ---------- | ---------- | ------------ | ----------------------------- |
  | Clan and members | `clan-sync` (existing) | 30 minutes | 30 minutes | 1 hour       | `HC_CLAN_SYNC_URL` (existing) |
  | River race       | `river-race-sync`      | 1 hour     | 1 hour     | 2 hours      | `HC_RIVER_RACE_SYNC_URL`      |
  | Race log         | `race-log-sync`        | 1 day      | 1 day      | 48 hours     | `HC_RACE_LOG_SYNC_URL`        |
  | Member battles   | `member-battle-sync`   | 2 hours    | 2 hours    | 4 hours      | `HC_MEMBER_BATTLE_SYNC_URL`   |

- **FR-017**: Each run MUST be recorded with its kind, start and end time, outcome and counts (members listed, members
  joined and left, battles fetched and new) so failures are visible beyond the queue's 24-hour retention.
- **FR-018**: Any data a v1 feature does not use MUST NOT be stored; a new field needs a change to this spec.

### Key Entities _(include if feature involves data)_

- **Clan snapshot**: The synced clan at a point in time: tag, name, clan score, clan war trophies, member count.
  Append-only, timestamped in UTC.
- **Member**: A player who is or was in the synced clan: tag, current name, first-seen time, leave time. Deleted 90
  days after leaving.
- **Member snapshot**: A member's role, trophies, donations this week and last seen at a point in time. Append-only;
  deleted with the member.
- **Race snapshot**: The current river race at a point in time: period, each clan's tag, name, fame, decks used today
  and finish time, and the synced clan's participants' tags, fame and decks used. Append-only. A departed member's
  participation is deleted 90 days after they leave.
- **Finished race**: One race from the race log: season and section, finish time, the clan's trophy change, and each
  clan's finish rank, tag, name and fame. Stored once, kept indefinitely (no personal data).
- **Battle**: As in F1, now also from clanmates' logs, with the tag-retention rules in FR-012.
- **Sync run**: As in F1, with F2's job kinds and counts.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: On war days, at least 90 of the 96 race snapshots expected per day are stored; on other days at least 22
  of 24.
- **SC-002**: At least 46 of 48 clan and member snapshots expected per day are stored on a normal day.
- **SC-003**: Zero duplicate battles, finished races or snapshots after syncing overlapping logs, the same response
  twice, or a replay.
- **SC-004**: At any time, no data about a player who left more than 91 days ago exists outside raw or quarantined
  responses (which are themselves deleted after 30 days); no stored battle, snapshot or race holds any player's name
  except the member record; and no other clan's participant data is stored.
- **SC-005**: When any F2 job stops or every run fails, the owner is alerted within the window in FR-016 in 100% of
  induced-failure tests.
- **SC-006**: F1 and F2 together use less than 50% of every free-tier daily limit; F2 adds roughly 800 game API calls a
  day (96 clan, up to 96 race, 1 race log, about 590 member battle logs) and under 15,000 rows written a day.

## Assumptions

- The owner sets the clan tag as configuration, as with the player tag in F1 (Clarifications). If the owner is not in
  the member list, a warning is logged and the sync continues.
- The owner's own battles, profile snapshots and member snapshots are kept indefinitely, like F1's, whatever the
  owner's clan membership.
- Member and race snapshots of current members are kept indefinitely, as the playbook says snapshots are append-only
  "so trends can be charted"; the constitution's 90-day rule applies once a member leaves.
- Clan names and tags of the five clans in a race are clan data, not personal data; F1's rule against storing clan names
  and tags applies to players' clans in battles and is unchanged.
- Raw and quarantined responses (for example other clans' participants and opponents' names) are kept only 30 days and
  read only by replay and the owner, as in F1.
- Today's "when the war day ends" and F5's Path of Legends per member are left to those features' specs
  (Clarifications); F2 stores the race period with each snapshot.
- Health-check schedules and grace periods (FR-016) are set by the owner in the monitoring service; this is a manual
  step listed in the plan. The owner creates the three new checks and their Worker secrets (agents never handle
  secrets), and the implementation adds the secret names to the secrets list in `docs/architecture/README.md`.
- The playbook's de-duplication "by time and opponent" is superseded by the constitution and F1's battle ID, as in F1.
- No screen is part of F2; it produces stored data for F3, F5, F6 and F8.

## Notes for the plan

From the security reviewer agent on the spec PR; the plan must cover it.

- The plan MUST state that raw and quarantined responses are kept only for replay and owner-made fixtures, are read
  only by the replay job and the owner, and are deleted at 30 days, so the 90-day promise is not read as covering raw
  data (FR-015).
