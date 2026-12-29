# Feature Specification: Today screen (F3)

**Feature Branch**: `claude/eloquent-dirac-5sykqs`

**Created**: 2026-12-23

**Status**: Ready

**Changed by**: [F4b](../006-deck-doctor-v2/spec.md#what-this-replaces) replaces what the Today screen shows and how. Its table lists each rule
replaced; the others still apply.

**Input**: Issue #98, "F3 Today screen": "One mobile-first screen: my war decks left today and when the war day ends;
clan position in the river race; trophies and W/L since midnight (UK time); last 5 battles; today's nemesis card; latest
news headline; clan UK rank and movement."

## Clarifications

### Session 2026-12-23

Answered from issue #98, `docs/playbook.md` and `docs/product/` only.

- Q: How many war decks does a player have each war day? → A: 4 (playbook, war hero badge: "all 4 decks used every day of
  a race"; notification: "You have 4 war decks left") (FR-003).
- Q: What does each of the last 5 battles show? → A: A win/loss chip (playbook, Today: "last 5 battles as W/L chips")
  (FR-009).
- Q: How is a nemesis card measured, and from what sample? → A: As the deck doctor does: the loss rate when the card is
  in the opponent's deck compared with the overall loss rate, only for cards in 6 or more of the owner's battles, with
  the sample size shown (playbook, "How the deck doctor finds weaknesses") (FR-010).
- Q: What is stored about news, from where and how often? → A: Title, date and link only, from the official blog, every
  6 hours (backlog F7) (FR-017).
- Q: How often are the UK ranking and the card list fetched? → A: Hourly and daily (playbook, "The data") (FR-014,
  FR-016).
- Q: When is the owner alerted that news has stopped? → A: When no headlines have been parsed for 3 days (playbook,
  "Monitor and improve") (FR-019).

These seven could not be answered from those sources. The owner accepted the suggested defaults on the spec PR:

- Q: Does F3 collect the data that no job collects yet (the clan's UK rank, news and card names)? → A: Yes. F3 adds three
  small jobs (UK clan ranking, card list, news), each storing only what this screen shows; F6 and F7 extend them later
  (FR-014 to FR-019).
- Q: How does the app know when the war day ends, given that the stored race data has no end time? → A: From the last
  change of war day seen in the stored race snapshots, always shown as "about". With no change seen in the last 7 days,
  10:00 UTC is used (FR-005).
- Q: Which battles decide "today's nemesis card"? → A: The last 30 days, recalculated through the day and labelled "last
  30 days", because at about 2 battles a day (Phase 0 spike) a midnight-only count would almost never reach 6 battles
  with one card. Only 1v1 battles with one deck a side count, because in 2v2, duels and boat battles one card can't be
  tied to one result (FR-010).
- Q: Which UK rank is shown, and movement since when? → A: The clan ranking (by clan score), not the clan-war ranking,
  with movement since midnight UK time. Rank records are deleted once 48 hours old, as nothing else uses them (FR-012,
  FR-015).
- Q: What counts in "trophies and W/L since midnight"? → A: Current trophies with the change since midnight, and wins and
  losses over every type of battle the owner played, with draws shown separately when there are any (FR-007, FR-008).
- Q: How is the clan's race position worked out, and what shows outside war days? → A: Finished clans first, by finish
  time, then the rest by fame; equal fame shares a position. On training days the position still shows, and the war-decks
  panel says "No war today" (FR-004, FR-006).
- Q: Whose figures do invited clanmates see? → A: The owner's, as "my" in the issue means the owner. A view per person
  would be a separate feature (FR-002).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See what the war needs from me (Priority: P1)

As the owner, I want to see how many war decks I have left, when the war day ends and where the clan stands in the river
race, so that I never waste a war deck.

**Why this priority**: It is the only part of the screen with a deadline. Unused war decks are lost when the day ends.

**Independent Test**: Load the screen over stored race snapshots for a war day, a training day and no race, and check the
decks left, end time and clan position in each.

**Acceptance Scenarios**:

1. **Given** a war-day snapshot in which the owner used 1 deck today, **When** the screen opens, **Then** it shows
   3 of 4 war decks left, the time the data was fetched, and when the war day ends in UK time and as time remaining,
   marked "about".
2. **Given** the owner used all 4 decks today, **When** the screen opens, **Then** it shows that no decks are left and
   all are used.
3. **Given** the latest snapshot is a training day, **When** the screen opens, **Then** the war-decks panel says "No war
   today" with no count or end time, and the clan's position still shows.
4. **Given** two consecutive snapshots at 09:45 and 10:00 UTC with different war days, **When** the screen opens later
   that day, **Then** the war day is shown as ending about 09:45 UTC the next day, converted to UK time.
5. **Given** the shown end time has passed and no snapshot of the next day is stored, **When** the screen opens,
   **Then** no deck count is shown and the panel says it is waiting for the next update.
6. **Given** five clans with fame 5000, 4000, 4000, 3000 and 2000 and none finished, **When** the synced clan is one of
   those on 4000, **Then** its position is shown as joint 2nd of 5.
7. **Given** one clan has finished, **When** the screen opens, **Then** that clan ranks above every unfinished clan.
8. **Given** the clan is in no race, **When** the screen opens, **Then** both panels say so and show no figures.

---

### User Story 2 - See how my day is going (Priority: P1)

As the owner, I want my trophies, my record since midnight and my last 5 battles, so that I can see at a glance whether
today is going well.

**Why this priority**: It is the everyday reason to open the app, and it needs only data F1 already stores.

**Independent Test**: Load the screen over stored battles and profile snapshots either side of midnight UK time, in winter
and in summer, and check the record, trophy change and chips.

**Acceptance Scenarios**:

1. **Given** the owner has 3 wins and 2 losses since midnight UK time, **When** the screen opens, **Then** it shows
   3 wins, 2 losses and 5 battles.
2. **Given** a date in British Summer Time and battles at 22:59 and 23:01 UTC the evening before, **When** the screen
   opens, **Then** only the 23:01 battle counts as today's.
3. **Given** the last profile snapshot before midnight had 6,500 trophies and the latest has 6,560, **When** the screen
   opens, **Then** it shows 6,560 trophies, up 60 since midnight.
4. **Given** no profile snapshot was stored in the 2 hours before midnight, **When** the screen opens, **Then** current
   trophies show without a change, and the screen says the change is not available.
5. **Given** more than 5 stored battles, **When** the screen opens, **Then** the owner's 5 most recent appear newest
   first, whatever day they were played, each marked win, loss or draw in text and not by colour alone.
6. **Given** a stored battle between two clanmates that the owner did not play, **When** the screen opens, **Then** it
   affects none of the owner's figures.
7. **Given** no battles since midnight, **When** the screen opens, **Then** the record says "No battles yet today".

---

### User Story 3 - See the card that is beating me (Priority: P2)

As the owner, I want to see my nemesis card, so that I know what to watch for in my next battle.

**Why this priority**: It is useful and fun, but nothing is lost if it is missing for a while.

**Independent Test**: Load the screen over hand-made battles with known loss rates per card and check the card chosen, its
figures and the case where no card qualifies.

**Acceptance Scenarios**:

1. **Given** 20 qualifying battles with 10 losses, and Mega Knight in 8 of them with 6 losses, more above the overall rate
   than any other card, **When** the screen opens, **Then** it shows Mega Knight, "75% lost, 8 battles" and "50% lost
   overall, 20 battles", labelled "last 30 days".
2. **Given** a card in 5 qualifying battles, all lost, **When** the nemesis card is chosen, **Then** that card is not
   considered.
3. **Given** no card appears in 6 or more qualifying battles, or none has a loss rate above the overall rate, **When**
   the screen opens, **Then** no card or percentage shows and the panel says which of the two is the reason.
4. **Given** 2v2, duel and boat battles, **When** the nemesis card is chosen, **Then** they are not counted.
5. **Given** the chosen card's name is not yet stored, **When** the screen opens, **Then** the panel says the card's name
   is not available yet, and never shows a different card in its place.

---

### User Story 4 - See where the clan ranks in the UK (Priority: P2)

As the owner, I want the clan's UK rank and whether it has moved today, so that I can follow our progress.

**Why this priority**: It changes slowly, and the fuller view is F6.

**Independent Test**: Run the ranking job against fixtures with the clan at different ranks and absent, then check what is
stored and what the screen shows.

**Acceptance Scenarios**:

1. **Given** the clan was 121st at the last fetch before midnight UK time and is 119th now, **When** the screen opens,
   **Then** it shows 119th in the UK, up 2 since midnight.
2. **Given** the clan is not in the latest list of 999 clans, **When** the screen opens, **Then** it says "Not in the UK
   top 999" and no movement.
3. **Given** the clan was not listed before midnight and is now, **When** the screen opens, **Then** it shows the rank and
   "new on the list".
4. **Given** no ranking fetch in the 2 hours before midnight, **When** the screen opens, **Then** the rank shows without
   movement.
5. **Given** a ranking response, **When** it is stored, **Then** only the fields FR-015 lists are stored, and no other
   clan's data.

---

### User Story 5 - See the latest news headline (Priority: P3)

As the owner, I want the latest official headline, so that I hear about balance changes and new seasons.

**Why this priority**: News arrives only every few weeks and is easy to find elsewhere.

**Independent Test**: Run the news job against saved copies of the blog page, including one with a changed layout, and
check what is stored and shown.

**Acceptance Scenarios**:

1. **Given** a blog page with several posts, **When** the news job runs, **Then** the newest post's title, date and link
   are stored in place of the previous ones, and the screen shows the title and date linking to the post. The stored
   headline is replaced only by one with the same or a later date: a run that finds only older posts keeps it and
   succeeds.
2. **Given** a page from which no headline can be read, **When** the job runs, **Then** the stored headline is unchanged,
   the run is recorded as failed and reported, and no success signal is sent.
3. **Given** a title containing markup, or a link that leads anywhere but the official site, **When** it is processed,
   **Then** the markup is shown as plain text and the post with the bad link is not stored.
4. **Given** posts linking to `https://supercell.com.example.net/post`, `https://notsupercell.com/post` and
   `http://supercell.com/post`, **When** they are processed, **Then** none of them is stored.

---

### Edge Cases

- **Clock changes**: "today" runs from midnight to midnight UK time, so it lasts 23 or 25 hours on the days the clocks
  change.
- **Screen left open past midnight**: returning to it refreshes every panel for the new day (FR-013).
- **Data is old because a sync has stopped**: the figures still show, with their time and an "out of date" mark (FR-011).
- **The owner is not in the race's participant list** (for example, joined the clan mid-race): the panel says there is no
  war data for the owner, and does not assume 4 decks left.
- **More than 4 decks are reported as used**: decks left is 0, never negative.
- **Race just started, every clan on 0 fame**: the panel says the race has not started moving, rather than "joint 1st".
- **A gap in race snapshots hides the change of war day**: that change is not used to work out the end time (FR-005).
- **First day of use**: every panel has an empty state; none shows zero as if it were a measured figure.
- **Two cards tie for nemesis**: the one in more battles is shown, then the one with the lower card ID.
- **The configured clan changes**: ranks stored for the old clan are not used to work out movement.
- **A blog post has no readable date**: the post is skipped, because "latest" can't be decided without one.
- **The phone is offline**: the screen says it can't load, and shows no saved figures as if they were current.

## Requirements _(mandatory)_

### Functional Requirements

**The screen**

- **FR-001**: The app MUST open on one Today screen, designed for a phone first, with these panels in this order: war decks
  left and war day end; clan position in the river race; trophies and record since midnight; last 5 battles; nemesis card;
  clan UK rank and movement; latest news headline.
- **FR-002**: "My" figures MUST be those of the configured player (the owner), whoever is viewing. The screen, and any
  response it is built from, MUST NOT contain any player's name or any player's tag.
- **FR-003**: On a war or colosseum day the screen MUST show the owner's war decks left today: 4 minus the decks used today
  in the latest race snapshot, and never less than 0.
- **FR-004**: On a training day the war-decks panel MUST say "No war today" and show no count or end time. With no current
  race, the war-decks and position panels MUST say so.
- **FR-005**: The screen MUST show when the war day ends, in UK time and as time remaining, marked "about". The end MUST
  be worked out as follows:
  1. Find the latest change of race period index in the last 7 days between two consecutive race snapshots at most 1 hour
     apart. The change time is the UTC time of day of the earlier snapshot, so the shown end is never later than the real
     one.
  2. With no such change, the change time is 10:00 UTC.
  3. The war day ends at the first occurrence of the change time after the current war day was first seen.

  Once that time has passed, and until a snapshot of the next day is stored, the panel MUST show no deck count and say it
  is waiting for the next update.

- **FR-006**: The screen MUST show the clan's position among the clans in the latest race snapshot, and how many clans
  there are. Finished clans rank first, earliest finish first; the others rank by fame, highest first; clans with equal
  fame share a position, shown as joint. When every clan has 0 fame, no position is shown.
- **FR-007**: The screen MUST show the owner's trophies from the latest profile snapshot, and the change since the last
  snapshot taken at or before midnight UK time. If that snapshot was taken more than 2 hours before midnight, or does not
  exist, no change is shown and the screen says so.
- **FR-008**: The screen MUST show the owner's wins and losses, and draws when there are any, with the number of battles,
  for battles of every type whose battle time is at or after midnight UK time today. Battles the owner did not play MUST
  NOT be counted. A battle F1 stores once counts once, including a duel.
- **FR-009**: The screen MUST show the owner's 5 most recent battles, newest first, each as a win, loss or draw chip whose
  meaning does not depend on colour. If fewer are stored, it shows those.
- **FR-010**: The screen MUST show the owner's nemesis card, chosen by fixed rules from battles in the last 30 days in
  which each side had one player with one deck; 2v2, duel and boat battles are excluded:
  1. A card's loss rate is losses divided by battles, over the battles in which it was in the opponent's deck; the overall
     loss rate is the same over all qualifying battles. A draw counts as a battle but not a loss.
  2. Only a card in 6 or more qualifying battles is considered. A card counts as the same card whatever its level or its
     Evolution or Hero slot.
  3. The nemesis is the card whose loss rate is furthest above the overall rate. Ties go to the card in more battles, then
     the lower card ID.

  It MUST show the card's name, both loss rates, the number of battles behind each, and the words "last 30 days". If no
  card qualifies, it MUST show no card and no rate, and say why.

- **FR-011**: Each panel except the news headline MUST show when its data was fetched, in UK time. A panel MUST be marked
  out of date when its data is older than its job's alert window: 2 hours for battles, profile, race and UK rank, and 3
  days for news. A panel that has no data or fails to load MUST say so without affecting the others.
- **FR-012**: The screen MUST show the clan's rank in the UK clan ranking from the latest ranking record, and the places
  moved since the last record fetched at or before midnight UK time, saying "up", "down" or "no change" in words. If that
  record was fetched more than 2 hours before midnight, or does not exist, no movement is shown. If the clan is not
  listed, the screen MUST say it is not in the top N, where N is the number of clans listed.
- **FR-013**: The screen MUST load current figures when it opens and when the viewer returns to it. "Today" MUST be the
  current date in Europe/London, whatever the viewer's device is set to. Every time shown MUST be in UK time; stored times
  stay in UTC. Opening or refreshing the screen MUST NOT call the game API or the news site.

**New data**

- **FR-014**: The system MUST fetch the UK clan ranking every hour, from a scheduled background job only.
- **FR-015**: Each ranking fetch MUST append one ranking record holding only: the fetch time (UTC), the configured clan's
  tag, its rank (empty when not listed) and the number of clans listed. No other clan's data may be stored outside raw or
  quarantined responses, which are deleted after 30 days (FR-018). Records MUST be deleted by the first daily retention run
  after they are 48 hours old.
- **FR-016**: The system MUST fetch the game's card list every day, from a scheduled background job only, and store for
  each card only its ID and name, updating a name that changed. A card missing from a later list MUST be kept, so that
  older battles can still be named. F4 adds one field, the card's elixir cost
  ([F4 FR-017](../004-deck-doctor/spec.md#functional-requirements)).
- **FR-017**: The system MUST read the official blog's headlines every 6 hours, from a scheduled background job only,
  and store only the newest post's title, date and link, replacing the previous one. The stored headline MUST be
  replaced only by one with the same or a later date; a run that finds only older posts MUST keep it and succeed. A post
  MUST be stored only if its title is plain text of at most 200 characters, its date can be read, and its link uses
  HTTPS and its host is exactly `supercell.com` or `www.supercell.com`. The screen MUST show the title as text only, and
  the link MUST give the opened page no access to the app and no referrer. The page itself MUST NOT be stored.
- **FR-018**: Ranking and card-list fetches MUST follow F1's rules: through the single game API client (F1 FR-003),
  validated before anything is stored (F1 FR-004), raw responses kept 30 days for replay only (F1 FR-009, FR-010), and
  invalid responses quarantined for 30 days (F1 FR-018). Replay MUST NOT create duplicate records or replace a newer card
  name with an older one. Tests MUST use synthetic fixtures and MUST NOT call the real API or the blog.
- **FR-019**: Each new job MUST record every run with its start, end, outcome and error cause, and report failures to error
  tracking without secrets or response bodies (F1 FR-013). Each MUST have its own health check, whose address is held only
  as a Worker secret:

  | Job             | Healthchecks check  | Period  | Grace    | Alerts after | Worker secret              |
  | --------------- | ------------------- | ------- | -------- | ------------ | -------------------------- |
  | UK clan ranking | `clan-ranking-sync` | 1 hour  | 1 hour   | 2 hours      | `HC_CLAN_RANKING_SYNC_URL` |
  | Card list       | `card-list-sync`    | 1 day   | 1 day    | 48 hours     | `HC_CARD_LIST_SYNC_URL`    |
  | News            | `news-sync`         | 6 hours | 66 hours | 72 hours     | `HC_NEWS_SYNC_URL`         |

  The ranking and card-list jobs MUST send success and failure signals as in F1 (F1 FR-011). The news job MUST send only
  success signals, when a headline was read, so that the owner is alerted after 3 days without one and not at the first
  failure.

**Data rules and notices**

- **FR-020**: F3 MUST store only the fields that FR-015 to FR-017 and FR-019 list; any other field needs a change to this
  spec. Data no feature uses MUST NOT be stored.
- **FR-021**: F3 MUST store no player's name or tag. The data it reads keeps its existing rules: non-members' names are
  never stored, and non-members' tags are deleted 90 days after storing (F1 FR-017). The nemesis card MUST be worked out
  from cards and results alone, so it needs no opponent's tag.
- **FR-022**: The Today screen MUST carry the unofficial fan-content notice in its footer, in every state including loading
  and errors: "This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and
  Supercell is not responsible for it. For more information see Supercell's Fan Content Policy:
  www.supercell.com/fan-content-policy." The screen's page title MUST NOT use Supercell's or the game's trademarks.
- **FR-023**: Every request for the screen or its data MUST be authenticated like every other request (constitution X).
  The screen is read-only.
- **FR-024**: Every figure worked out from battles MUST show how many battles it is based on. The last 5 battles are
  individual results, not a statistic.

### Key Entities _(include if feature involves data)_

- **Ranking record** (new): The clan's place in the UK clan ranking at one fetch: time, clan tag, rank or not listed,
  number of clans listed. Deleted after 48 hours.
- **Card** (new): A card's ID and name. Kept, one per card. No personal data.
- **Headline** (new): The newest official blog post: title, date and link. Only one is held.
- **Battle, profile snapshot, race snapshot** (F1, F2): Read, never changed, by this feature.
- **Sync run** (F1, F2): Also records the three new jobs.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: The Today screen loads in under 2 seconds on a mid-range phone.
- **SC-002**: The owner can say how many war decks are left and when the day ends within 5 seconds of the screen loading.
- **SC-003**: For a set of hand-made battles and snapshots covering both clock changes and either side of midnight, 100%
  of the figures on the screen match those worked out by hand.
- **SC-004**: On a normal war day, decks left and clan position are no more than 20 minutes behind the game's own data
  source.
- **SC-005**: No nemesis card is ever shown from fewer than 6 battles, and every rate shown has its number of battles
  beside it.
- **SC-006**: The screen meets WCAG 2.2 AA with no violations found by the automated check, and needs no sideways
  scrolling on a screen 360 pixels wide.
- **SC-007**: At any time, outside raw or quarantined responses (which are themselves deleted after 30 days), F3's stored
  data holds no player's name or tag and no clan's data but the configured clan's. No ranking record is more than 72 hours
  old.
- **SC-008**: When any new job stops or keeps failing, the owner is alerted within the window in FR-019, in 100% of
  induced-failure tests.
- **SC-009**: With F3 added, the app still uses less than 50% of every free-tier daily limit. F3 adds about 25 game API
  calls and 4 blog reads a day.

## Assumptions

- F1 and F2 are running and their stored data is the only source for war decks, position, trophies, record, last 5
  battles and the nemesis figures. F3 changes none of their schedules or stored fields.
- Tapping through to the battles behind a figure, or to the deeper screens, is outside F3; those screens are F4 to F7. The
  only link out of the screen is the news headline.
- The nemesis card is shown by name, without an image: images would mean storing or loading more than the issue asks for.
- F4 applies the deck doctor's rule per deck and mode in its own spec. The nemesis card and F4 should share one calculation
  so that they can't disagree.
- The race period index changes once per war day. The plan checks this against F2's fixtures and stored snapshots.
- UK location ID 57000248 and the official blog page were confirmed in the Phase 0 spike (ADR-0002).
- The blog is not part of the game API, so the single-client rule does not apply to it. It is still read only by a
  background job, and everything read from it is treated as untrusted text.
- Ranking responses kept for replay hold clan data only, no player data.
- The system-status panel on the current page moves below the Today panels.
- The owner creates the three health checks and their Worker secrets (agents never handle secrets). The implementation adds
  the secret names to `docs/architecture/README.md` and the checks to a runbook.
- War-deck reminders, the AI recap and other notifications are v2.

## Notes for the plan

- Check whether each clan's `fame` in the current race rises during a war day or only when the day closes. F2 stores no
  other clan-level score, so if it rises only at the close, the position in FR-006 would lag by up to a day. That would
  need a change to this spec and F2's, for the owner to decide.
- From the security reviewer agent on the spec PR: the plan MUST limit the blog read (FR-017) with a timeout, a response
  size cap, a fixed host (`supercell.com` or `www.supercell.com`) and no redirects to any other host.
