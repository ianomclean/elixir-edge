# Feature Specification: Clan screen (F5)

**Feature Branch**: `claude/optimistic-fermat-apfzu6`

**Created**: 2026-12-27

**Status**: Ready

**Input**: Issue #150, "F5 Clan screen": "Member table with trophies, Path of Legends, donations this week, war decks used
today and this race, last seen. Highlight me and show my percentile per column; show my rival (the clanmate just above me
in trophies)."

## Clarifications

### Session 2026-12-27

Answered from the issue, `docs/playbook.md` and `docs/product/` only.

- Q: Which members are in the table? → A: Every current member (playbook, Clan: "Every member with trophies…"). Players who
  have left are not shown (FR-002).
- Q: Which figures get a percentile? → A: All six, including last seen (playbook, Clan: "your percentile in each column")
  (FR-008).
- Q: Where does each member's Path of Legends come from? → A: The player profile, which the playbook lists as the source of
  "Trophies, Path of Legends, card levels, current deck". Its clan and member-list row gives only "Trophies, donations, role,
  last seen" (playbook, "The data") (FR-014).
- Q: How many profiles may one job fetch? → A: At most 10, as queue messages carry "up to 10 API calls each" (playbook,
  "Staying inside free limits") (FR-015).
- Q: May opening the screen fetch anything from the game? → A: No. Jobs collect the data and screens read what is stored
  (playbook, "Reference architecture") (FR-013).

These five could not be answered from those sources. The owner accepted the suggested defaults on the spec PR:

- Q: What does "my percentile" mean, and what happens with ties? → A: The share of the other members with a value who are below
  me, for example "ahead of 62% of 47". Members level with me are not counted as below, and their number is shown. It needs at
  least 10 other members with a value (FR-008, FR-009).
- Q: Who is my rival when nobody has more trophies than me? → A: Members are ordered by trophies, then by Path of Legends. My
  rival is the nearest member strictly above me. If nobody is, the screen says I'm top of the clan (FR-011, FR-012).
- Q: What does Path of Legends show, and what puts one member above another? → A: This season's league, with the rating and
  global rank where the game gives them. A higher league is better, then a higher rating (FR-005).
- Q: What do the war-deck figures show outside war days? → A: "Today" says "No war today", with no figures or percentile.
  "This race" still shows whenever there is a current race (FR-006).
- Q: How are the members ordered? → A: By trophies, highest first, and they can be re-ordered by any figure (FR-003).

The owner also decided on the spec PR:

- Q: What does the screen look like? → A: It follows the look and components of F4b, `specs/006-deck-doctor-v2`, which describes
  the mockups on issue #153: dark panels, gold accent, the shared bottom tab bar, and short labels with details behind a tap
  (FR-024).
- Q: How is the clan shown on a phone? → A: Not as a table. My row is pinned at the top, my rival is a card above the list, and
  each row shows rank, name and one figure. A row of buttons switches the figure, and my percentile shows for the chosen one
  (FR-025 to FR-029).
- Q: Should FR-022 name the sign-in check? → A: Yes, as the security reviewer suggested (FR-022).

### Decision: how each member's Path of Legends is obtained

F2 left this to F5 (F2, Clarifications). A new job, `member-profile-sync`, fetches the profile of every current member except
the owner every 6 hours, at most 10 per batch. The owner's comes from the profile F1 already fetches every 30 minutes. Only
the latest league, rating and rank are stored.

| Option                                   | Verdict                                                                                              |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Player profile for each member, 6-hourly | Chosen: the only source covering everyone; up to 196 calls a day; normally at most about 6 hours old |
| The same, every 30 minutes or 2 hours    | Rejected: 588 to 2,352 calls a day for a figure that changes slowly                                  |
| The same, daily                          | Rejected: 49 calls, but up to a day behind the other figures and after a season reset                |
| Path of Legends rankings (UK and global) | Rejected: list only the top 200 players each, so most members would be missing                       |
| Work it out from members' stored battles | Rejected: the league isn't stored, and members who haven't played would have none                    |
| Fetch when the screen is opened          | Rejected: the game API may never be called from a user request                                       |

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See the whole clan (Priority: P1)

As the owner, I want every member's figures in one place with my own row highlighted, so that I can compare us and see who
isn't using their war decks.

**Why this priority**: It is the screen itself; percentiles and the rival are read from it. Five of its six figures need only
data F2 already stores.

**Independent Test**: Load the screen over stored clan, member and race snapshots for a war day, a training day and no race,
and compare every figure with the stored ones.

**Acceptance Scenarios**:

1. **Given** 48 current members, **When** the screen opens, **Then** 48 members are listed, and each one's trophies, Path of
   Legends, donations this week, war decks used today, war decks used this race and last seen can be read.
2. **Given** the owner is a member, **When** the screen opens, **Then** the owner's row is highlighted and marked "You" in
   text, not by colour alone.
3. **Given** a player who left the clan yesterday and whose record is still stored, **When** the screen opens, **Then** they
   are not shown.
4. **Given** a war day in which a member used 3 decks today and 11 this race, **When** the screen opens, **Then** their row
   shows "3 of 4" and "11".
5. **Given** a training day, **When** the screen opens, **Then** war decks today says "No war today" and this race still
   shows.
6. **Given** a member who is not in the race's participant list, **When** the screen opens, **Then** both war figures say "not
   in race", not 0.
7. **Given** a member last seen 3 days before the screen opens, **When** it opens, **Then** their row says "3 days ago".
8. **Given** a screen 1,280 pixels wide, **When** it opens, **Then** a table shows all six figures for every member, ordered by
   trophies, with the owner's percentile for each figure.
9. **Given** that table, **When** the viewer orders it by donations, **Then** the rows and ranks change to match, members without
   a figure come last, and the new order is announced to screen readers.

---

### User Story 2 - Read the clan on my phone (Priority: P1)

As the owner, I want one figure at a time in a simple list, with my own row and my rival always easy to find, so that I can read
the clan at a glance on my phone.

**Why this priority**: The phone is where the app is mostly opened, and seven columns can't be read there.

**Independent Test**: Open the screen at 360 pixels wide over 48 hand-made members, choose each figure in turn, and compare the
order, ranks, pinned row, rival card and percentile with those worked out by hand.

**Acceptance Scenarios**:

1. **Given** a screen 360 pixels wide, **When** it opens, **Then** no table shows; from the top there are the owner's row, the
   rival card, the figure buttons with "Trophies" chosen and the list, and nothing scrolls sideways.
2. **Given** the list, **When** it shows, **Then** each row has only the member's rank, name and trophies.
3. **Given** the owner is 23rd of 48 on trophies, **When** the viewer scrolls to the 48th member, **Then** the owner's row, with
   rank 23, name, "You", trophies and percentile, is still in view at the top and covers no other row that has focus.
4. **Given** the owner is 23rd, **When** the viewer scrolls to 23rd place, **Then** the owner is also there in the list,
   highlighted and marked "You".
5. **Given** the viewer taps "Donations", **When** the list updates, **Then** every row shows donations, the order and ranks are by
   donations, the pinned row shows the owner's donations, rank and percentile for donations, and the button is marked as chosen
   other than by colour alone.
6. **Given** each of the six buttons is tapped in turn, **When** the list updates, **Then** it shows that figure without fetching
   anything, and the rival card doesn't change.
7. **Given** two members share the highest donations, **When** donations are chosen, **Then** both have rank 1 and the next member
   has rank 3.
8. **Given** a member who isn't in the race, **When** "War race" is chosen, **Then** they are at the end of the list with no rank
   and "not in race".
9. **Given** a training day, **When** "War today" is chosen, **Then** "No war today" shows once, with no ranks, figures or
   percentile.
10. **Given** only 9 other members have a Path of Legends value, **When** "Path of Legends" is chosen, **Then** the pinned row shows
    "9 of 10 members needed" in place of a percentile.
11. **Given** any row, **When** it is tapped, or opened by keyboard, **Then** all six of that member's figures show with their
    labels, the exact time last seen and when each was fetched.
12. **Given** any other screen of the app, **When** it opens, **Then** the bottom tab bar has a Clan tab, and tapping it opens this
    screen with Clan marked as the current tab.
13. **Given** the clan sync stopped 2 hours ago, **When** trophies are chosen, **Then** "out of date" shows without a tap.

---

### User Story 3 - See where I stand (Priority: P1)

As the owner, I want my percentile for each figure, so that I know what I'm good at and where I lag.

**Why this priority**: It turns a long list into an answer, using the same data.

**Independent Test**: Load the screen over hand-made members with known values, including ties and missing values, and compare
each percentile with one worked out by hand.

**Acceptance Scenarios**:

1. **Given** the owner's donations are above those of 30 of the 40 other members and equal to none, **When** the screen
   opens, **Then** it shows "ahead of 75% of 40".
2. **Given** 40 other members, 10 below the owner's trophies, 12 equal and 18 above, **When** the screen opens, **Then** it
   shows "ahead of 25% of 40, level with 12".
3. **Given** the owner was seen more recently than 20 of 40 other members, **When** the screen opens, **Then** last seen shows
   "ahead of 50% of 40".
4. **Given** only 9 other members have a value for a figure, **When** the screen opens, **Then** no percentile shows for it, and
   the screen says 9 of the 10 members needed have a value.
5. **Given** the owner has no value for a figure, **When** the screen opens, **Then** that figure has no percentile and says why.
6. **Given** a training day, **When** the screen opens, **Then** war decks today has no percentile.

---

### User Story 4 - See my rival (Priority: P2)

As the owner, I want to see the clanmate just above me in trophies and how far ahead they are, so that I have someone to
catch.

**Why this priority**: It is fun and quick to read, but the list already holds the answer.

**Independent Test**: Load the screen over hand-made members with clear gaps, with ties, and with the owner on top, and check
who is named.

**Acceptance Scenarios**:

1. **Given** the owner has 6,500 trophies and the next members above have 6,540 and 6,700, **When** the screen opens, **Then**
   the member on 6,540 is named as the rival, "40 trophies ahead".
2. **Given** nobody has more trophies, and of three members level with the owner's 14,000 one is in league 4 and two in league
   3 while the owner is in league 2, **When** the screen opens, **Then** the rival is one of the two in league 3, "level on
   trophies, ahead on Path of Legends".
3. **Given** nobody is above the owner in either, **When** the screen opens, **Then** it says the owner is top of the clan and
   names no rival.
4. **Given** a member with equal trophies and no stored Path of Legends, **When** the rival is chosen, **Then** that member is
   not treated as above the owner.

---

### User Story 5 - Path of Legends is kept up to date (Priority: P2)

As the owner, I want each member's Path of Legends collected in the background and an alert if that stops, so that the figure
can be trusted.

**Why this priority**: The screen is useful without this figure, but no other job supplies it.

**Independent Test**: Run the job against fixtures for 23 synthetic members, including one failing and one invalid profile,
and check the batches, the stored fields, the signals and deletion after a member leaves.

**Acceptance Scenarios**:

1. **Given** 23 current members besides the owner, **When** the job runs, **Then** 23 profiles are fetched in 3 batches of at
   most 10, and the owner's is not fetched.
2. **Given** a valid profile, **When** it is processed, **Then** only the fields FR-016 lists are stored, in place of that
   member's previous ones.
3. **Given** one profile in a batch fails or is invalid, **When** the batch runs, **Then** the others are stored, the failed
   member's previous record is unchanged, an invalid response is quarantined, and the batch counts as failed.
4. **Given** a member with no Path of Legends result this season, **When** their profile is processed, **Then** the record
   says so and the screen shows "none this season", not league 0.
5. **Given** a member has left, **When** the next daily retention run finishes, **Then** their Path of Legends record is gone.
6. **Given** a batch message naming a player who left before it ran, **When** it runs, **Then** nothing is stored for them.
7. **Given** no batch has succeeded for 12 hours, **When** the 12 hours pass, **Then** the owner has been alerted.

---

### Edge Cases

- **The owner is not in the clan's member list**: the list shows without a pinned row, highlight, percentiles or rival, and says
  why.
- **A member has just joined**: Path of Legends says "not fetched yet" until the next run, at most about 6 hours. They count in
  the figures for which they have a value.
- **A new week or race has just started**: donations or decks are 0 for everyone, so the owner is "ahead of 0%, level with"
  everyone. That is a measured 0 and shows as one.
- **The war day has ended but no snapshot of the next day is stored**: war decks today shows no figures and says it is waiting
  for the next update, as on the Today screen (F3 FR-005).
- **More than 4 decks are reported as used today**: shown as "4 of 4".
- **Two members have the same name**: both rows show; nothing treats them as one person.
- **Several members tie as the nearest above the owner**: the rival is the first by name, so the choice doesn't change between
  visits.
- **A name contains markup or very long or unusual characters**: it shows as plain text, is shortened to fit its row, and
  shows in full behind the tap.
- **Two members are level**: they share a rank. On trophies, the one ahead on Path of Legends is listed first, so the rival can
  have the same rank as the owner.
- **Text is enlarged to 200%**: rows grow, and no rank, name or figure is hidden.
- **The season resets**: old leagues show until the next run, with the time they were fetched.
- **One sync has stopped**: only the figures it feeds are marked out of date (FR-010).
- **The member list was refused as implausible** (F2 FR-013): the last accepted list shows, marked out of date when old enough.
- **The phone is offline**: the screen says it can't load, and shows no saved figures as if they were current.

## Requirements _(mandatory)_

### Functional Requirements

**The screen**

- **FR-001**: The app MUST have a Clan screen, designed for a phone first and opened from the Clan tab in the shared bottom tab
  bar, which appears with this feature (F4b FR-002). "Me" MUST be the configured player (the owner), whoever is viewing.
- **FR-002**: The screen MUST list every current clan member, including the owner, and say how many there are. A player recorded
  as having left MUST NOT be shown.
- **FR-003**: The screen MUST give each member's rank, name and six figures: trophies, Path of Legends, donations this week, war
  decks used today, war decks used this race, and last seen. Members MUST be ordered by one figure at a time, best first,
  opening on trophies, and the viewer MUST be able to choose any of the six. A member's rank is 1 plus the number of members
  with a better value, so members who are level share a rank. Level members are listed by name, except on trophies, where Path
  of Legends decides first (FR-011). Members without a value come last, with no rank.
- **FR-004**: Trophies, donations and last seen MUST come from each member's latest stored snapshot (F2 FR-004). Last seen MUST
  be shown as the time passed since then, with the UK date and time behind a tap.
- **FR-005**: Path of Legends MUST show this season's league number, with the rating when above 0 and the global rank when the
  game gives one. A higher league is better, then a higher rating. A member with no result this season shows "none this
  season", and one not fetched yet shows "not fetched yet"; both count as having no value.
- **FR-006**: War decks MUST come from the latest race snapshot (F2 FR-007). On a war or colosseum day, today shows decks used
  out of 4, never more than 4. On a training day it MUST say "No war today", and once the war day's end has passed it MUST wait
  for the next snapshot (F3 FR-004, FR-005). This race shows the decks used in the current race. A member missing from the
  participant list shows "not in race" and has no value. With no current race, both figures say so.
- **FR-007**: The owner's row MUST be highlighted and marked "You" in text, and that must not depend on colour.

**My percentile and my rival**

- **FR-008**: The screen MUST give the owner's percentile for each of the six figures, always showing the one for the figure
  chosen: the number of other current members whose value is worse than the owner's, divided by the number of other current members with a value, as a whole percentage rounded down.
  Higher is better for every figure, and for last seen, more recent is better. It MUST be shown with its sample size (the number
  of other members with a value) and, when there are any, the number level with the owner.
- **FR-009**: A percentile MUST be shown only when the owner and at least 10 other members have that figure.
  Otherwise the screen MUST show no percentile and say why. Below the minimum, the percentile MUST NOT be in the data sent to
  the screen either.
- **FR-010**: Each figure MUST show when its data was fetched, in UK time and behind a tap, and be visibly marked out of
  date when that is longer ago than its job's alert window: 1 hour for trophies, donations and last seen; 2 hours for war decks (F2 FR-016); and 12 hours
  for Path of Legends (FR-018). For Path of Legends the time shown is that of the oldest record in use, and each member's
  record that is out of date is marked. A figure that has no data or fails to load MUST say so without affecting the others.
- **FR-011**: The rival MUST be the nearest member strictly above the owner when current members are ordered by trophies, then
  by Path of Legends (FR-005). When trophies are equal, a member is above the owner only if both have a Path of Legends value
  and theirs is better. If several members tie as nearest, the first by name is chosen.
- **FR-012**: The screen MUST name the rival and show how many trophies ahead they are, or that they are level on trophies and
  ahead on Path of Legends, with both values. If nobody is above the owner, it MUST say the owner is top of the clan.
- **FR-013**: The screen MUST read only stored data, loading it when it opens and when the viewer returns to it. Opening it MUST
  NOT call the game API. Times are stored in UTC and shown in Europe/London.

**Look and phone layout**

- **FR-024**: The screen MUST use F4b's look and components as its spec defines them (F4b FR-001 to FR-003): the dark
  background and panels, the gold accent, its fonts and the tab bar. Every number MUST have a short visible label. Anything longer
  MUST sit behind a tap that also works by keyboard and screen reader. Every "out of date" mark, and every message that a figure
  is missing or has too few members, MUST stay visible. No paragraph of text may show, except the fan-content notice.
- **FR-025**: On a screen narrower than 768 pixels, the members MUST NOT be shown as a table with a column for each figure. From
  the top, the screen MUST show the owner's row, the rival card, the figure buttons, then the list. On a wider screen the list
  MUST be a table with all six figures and the owner's percentile for each, and the owner's row and the rival card stay above it.
- **FR-026**: The buttons MUST be "Trophies", "Path of Legends", "Donations", "War today", "War race" and "Last seen", in that
  order. Exactly one is chosen, shown in gold and marked in a way that doesn't depend on colour. All six MUST be visible at 360
  pixels wide, on a second line if needed. Choosing one MUST change the figure, order and ranks in the list, and the figure, rank
  and percentile in the owner's row, using data already loaded, and MUST be announced to screen readers.
- **FR-027**: The owner's row MUST stay pinned in view at the top while the list scrolls, showing their rank, name, "You", the
  chosen figure and the percentile with its sample size, such as "ahead of 62% of 47 · level with 12". The owner MUST also appear
  at their place in the list, highlighted (FR-007). The pinned row MUST NOT hide the item that has keyboard focus.
- **FR-028**: The rival card MUST show the label "Rival", the member's name, their trophies and the gap, such as "40 trophies
  ahead" (FR-012). It MUST stay the same whichever figure is chosen, because the rival is always decided on trophies. When there
  is no rival, the card says "Top of the clan".
- **FR-029**: Each row in the phone list MUST show only rank, name and the chosen figure. A tap on a row MUST show all six of that
  member's figures with their labels, the exact time last seen and the fetch times. Where a member has no value, the row says why
  in a few words, such as "not in race". When the chosen figure doesn't apply to anyone, such as war decks on a training day, the
  reason MUST show once, with the members in trophy order and no ranks or figures.

**New data**

- **FR-014**: The system MUST fetch the player profile of every current member except the owner every 6 hours, from a scheduled
  background job only. The owner's Path of Legends MUST come from F1's latest profile snapshot (F1 FR-008), with no extra
  fetch.
- **FR-015**: The job MUST work in batches of at most 10 players, each making at most 10 game API calls, not counting retries
  after a rate limit (F1 FR-003). A failure for one player MUST NOT stop the others in the batch.
- **FR-016**: Each valid profile MUST store only: the member's tag, the fetch time (UTC), and this season's Path of Legends
  league number, rating and global rank, each empty when not given. One record is kept per member and replaced at each fetch;
  no history is kept, because no feature uses it. Nothing else in the profile may be stored outside raw or quarantined
  responses. Nothing MUST be stored for a player who is not a current member when the batch runs.
- **FR-017**: New fetches MUST follow F1's rules: through the single game API client (F1 FR-003), validated before anything is
  stored (F1 FR-004), raw responses kept 30 days for replay only (F1 FR-009, FR-010), and invalid responses quarantined for 30
  days (F1 FR-018). Replay MUST NOT replace a newer record with an older one, recreate a record for a player who has left, or
  turn a member's profile into one of the owner's profile snapshots. Tests MUST use synthetic fixtures and MUST NOT call the
  real API.
- **FR-018**: The job MUST record each run with its start, end, outcome and error cause, and report failures to error tracking
  without secrets, names, tags or response bodies (F1 FR-013). It MUST have its own health check, with success and failure
  signals as in F1 (F1 FR-011). All batches of a run signal the same check, as in F2. Its address is held only as a Worker
  secret:

  | Job             | Healthchecks check    | Period  | Grace   | Alerts after | Worker secret                |
  | --------------- | --------------------- | ------- | ------- | ------------ | ---------------------------- |
  | Member profiles | `member-profile-sync` | 6 hours | 6 hours | 12 hours     | `HC_MEMBER_PROFILE_SYNC_URL` |

**Data rules and notices**

- **FR-019**: F5 MUST store only the fields that FR-016 and FR-018 list; any other field needs a change to this spec. Data no
  feature uses MUST NOT be stored. Ranks, percentiles, the order and the rival are worked out when the screen loads and are not
  stored.
- **FR-020**: F5 MUST NOT store any name; members' names stay only on F2's member record (F2 FR-004). Non-members' names MUST
  never be stored, and non-members' tags are deleted 90 days after storing (F1 FR-017). A member's Path of Legends record MUST be
  deleted by the first daily retention run after they leave, because only current members are shown. The rest of their data
  keeps F2's rule: deleted 90 days after they leave (F2 FR-014).
- **FR-021**: The screen, and any response it is built from, MUST contain current members' names, and MUST NOT contain any
  player's tag or the name of anyone who is not a current member. Names MUST be shown as plain text, and MUST NOT be written to
  logs, sent to error tracking, or saved on the viewer's device for offline use.
- **FR-022**: Every request for the screen or its data MUST be authenticated like every other request (constitution X): the API
  MUST re-validate the Cloudflare Access sign-in on every request, and a request that fails the check gets no data. The screen is
  read-only.
- **FR-023**: The screen MUST carry the unofficial fan-content notice in its footer in every state (F3 FR-022), reachable
  above the tab bar, and its page title MUST NOT use Supercell's or the game's trademarks.

### Free-tier budget

Worked out for a full clan of 50 (49 besides the owner), with every day a war day.

| Per day                     | F1 to F4    | F5 adds                                | Total       | Free limit  | Share |
| --------------------------- | ----------- | -------------------------------------- | ----------- | ----------- | ----- |
| Game API calls              | ≈ 1,102     | 49 × 4 = 196                           | ≈ 1,298     | None stated | —     |
| Queue operations            | ≈ 1,040     | 5 batches × 4 runs × 3 = 60            | ≈ 1,100     | 10,000      | 11%   |
| Database rows written       | < 11,000    | < 1,000 (records, raw responses, runs) | < 12,000    | 100,000     | < 12% |
| Database rows read          | ≈ 2,050,000 | 100 screen loads × 1,500 = 150,000     | ≈ 2,200,000 | 5,000,000   | 44%   |
| Outbound calls in one batch | —           | 10, plus 1 health-check signal         | 11          | 50 a run    | 22%   |

Rows read assume heavy use (100 loads each of the Today and Clan screens) and 5,000 of the owner's battles stored; the plan
must confirm that one load of this screen reads at most 1,500 rows. F4b makes no more game API calls, but stores and reads more
rows. Its plan sets those figures, so F5's plan adds them to this table.

The game API calls by feature: F1 144, F2 781, F3 25, F4 152. The game publishes no limit; the new total is above the
playbook's estimate of "about 1,200 calls/day", and the limit that applies is under 5 requests per second (constitution III).

### Key Entities _(include if feature involves data)_

- **Member Path of Legends record** (new): A current member's tag, league, rating, global rank and fetch time. One per member,
  replaced at each fetch, deleted after they leave.
- **Rank, percentile and rival** (worked out, not stored): The owner's standing among current members.
- **Member, member snapshot, race snapshot** (F2) and **profile snapshot** (F1): Read, never changed, by this feature.
- **Sync run** (F1, F2): Also records the new job.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: For a set of hand-made clans covering ties, missing values, 9 and 10 other members, and the owner first and last,
  100% of the percentiles, ranks, orders and rivals shown match those worked out by hand.
- **SC-002**: No percentile is ever shown for fewer than 10 other members, and every one has its sample size beside it.
- **SC-003**: On a phone, the owner can name their rival, and their rank and percentile on trophies, within 5 seconds of the
  screen loading, and reach any other figure with one tap.
- **SC-004**: The screen loads in under 2 seconds on a mid-range phone, with 50 members and a year of snapshots stored.
- **SC-005**: On a normal day, no member's Path of Legends is more than 7 hours old, except for members who joined since the
  last run.
- **SC-006**: The screen meets WCAG 2.2 AA with no violations found by the automated check, and every figure can be read without
  scrolling anything sideways on a screen 360 pixels wide. No text there is longer than three lines, except the footer notice
  and anything opened by a tap.
- **SC-007**: At any time, outside raw or quarantined responses (which are themselves deleted after 30 days), F5's stored data
  holds no name, no tag of anyone recorded as having left more than 48 hours ago, and no field that FR-016 and FR-018 don't list.
- **SC-008**: When the job stops or keeps failing, the owner is alerted within 12 hours of its last success, in 100% of
  induced-failure tests.
- **SC-009**: With F5 added, the app still uses less than 50% of every free-tier daily limit.

## Assumptions

- F4b (issue #153, `specs/006-deck-doctor-v2`) is merged and built before F5, as F5 uses its look, fonts and tab bar. "F4b FR-…"
  means that spec, which was still on its own PR when this was written. If it changes before merging, its merged version applies.
- F1 and F2 are running and their stored data is the source for every figure but Path of Legends. F5 changes none of their
  schedules or stored fields.
- Invited clanmates see the owner highlighted, as the owner decided for the Today screen (F3, Clarifications). A view per
  person would be a separate feature.
- Anyone the owner invites can see every current member's name and figures. The playbook expects this: the app is private, and
  the clan is told what it is.
- Donations this week and war decks used this race are the game's own running totals, which it resets.
- The member's role is not shown, because the issue doesn't list it.
- The owner's Path of Legends can be up to 6 hours fresher than other members'.
- Trends over time, clan averages, reminders to members and other clans' members are outside F5.
- The owner creates the health check and its Worker secret (agents never handle secrets). The implementation adds the secret
  name to `docs/architecture/README.md` and the check to a runbook.

## Notes for the plan

- The Phase 0 spike checked Path of Legends only in the owner's profile. The plan checks what a profile gives for a member who
  hasn't played it this season, and for one with a global rank.
- The plan checks whether the race's "decks used" total also counts battles on training days. If it does, "this race" would
  overstate war decks, and the owner decides what to show.
- Profile batches should not run at the same time as F2's member battle jobs or F4's top-deck batches.
- The plan checks F4b's merged spec and components for any change to the look, the tab bar or the requirement numbers used here.
- Percentiles and the rival are statistics, so their code should meet the constitution's 70% mutation score even though the
  clan module is tier 1.
- This is the first screen to send players' names to the browser, so the threat model needs updating with the implementation.
