# Feature Specification: Deck doctor v2 and Today redesign (F4b)

**Feature Branch**: `claude/vibrant-dirac-4tt4lr`

**Created**: 2026-12-27

**Status**: Draft (waiting for the owner's answers below)

**Input**: Issue #153, "F4b Redesign: Deck doctor v2 and Today": "Rebuild the Deck doctor and restyle the Today screen to
match the mockups attached as pictures in a comment on this issue. Every number has a short label; longer explanations sit
behind a tap. No paragraphs of text." The issue holds the full brief.

## Open questions for the owner

The issue, the F3 and F4 specs, `docs/playbook.md` and `docs/product/` don't answer these. The spec is written to the suggested
defaults, so accepting them changes nothing below.

1. **Where are the mockups?** The issue had no comments when this was written, so the spec follows the issue's text alone.
   _Default: once they are attached, the spec is checked against them before it is approved. Where a mockup and the text
   differ, the text wins until you say otherwise._
2. **Which battles do a deck's figures cover?** The issue picks the Ladder deck from the last 50 battles, but doesn't say what
   its win rate and "What beats this deck" count. _Default: every stored battle with that deck, as in F4: ladder and Path of
   Legends for the Ladder deck, single war battles for a war deck. At about 2 battles a day, 50 battles would leave most cards
   under F4's minimum of 6 (FR-006)._
3. **What happens to the F4 checks the issue doesn't mention?** These are archetype matchups, level gap, time pattern, win rate
   by mode, the list of all decks, and the elixir comparison with top players. _Default: they leave the screen, except the
   elixir comparison, which moves behind a tap on the average elixir. That keeps F4's daily top-deck job in use (FR-012)._
4. **Which card answers a card I lose to?** F4's card roles say what a card does, not what beats it. _Default: the fixed table
   in FR-015. A flying card is answered by one that hits air, a ground troop costing 5 or more elixir by a tank killer, and a
   cheaper ground win-condition troop by a building. Any other card gets no swap._
5. **What is one point on the 10-day trend line?** A single day rarely has the 5 battles a win rate needs. _Default: one point
   for each of the last 10 UK days, each the win rate over the 10 days ending that day. A point with fewer than 5 battles is
   left as a gap (FR-009)._
6. **How do the five chips fit F4's checks?** F4 counts a second small spell in place of a big one, calls a building optional,
   and also checks for a tank killer. _Default: F4's checks decide. "Big spell" is met by a second small spell, and says so. A
   missing building shows as a gap but never causes a swap. A missing tank killer has no chip but can still cause a swap
   (FR-018)._
7. **Which four war decks show if I used more than four?** Editing a deck in the week makes a new one. _Default: the most
   recently used first, skipping any that shares 5 or more cards with one already chosen, as that is an older version
   (FR-020)._
8. **Do decks used in duels and boat battles count as war decks?** _Default: yes for which decks I used, the cards and "played
   today". No for the win rate, because a duel has one result for two or three decks (FR-021)._
9. **What should the fame bars show during a war day?** F3 found signs that a clan's stored fame may only rise when the day
   closes, so the bars could stand still all day. _Default: show the stored fame, with the time it was fetched. Showing today's
   points instead would mean storing a new figure in F2, which I'd bring back to you (FR-027)._
10. **Where do card pictures load from, and which picture is used for an Evolution or Hero slot?** _Default: the app stores only
    the picture addresses, and your phone loads the pictures straight from the game's own picture server, which sees your
    internet address as any website does. A card in an Evolution or Hero slot shows the game's picture for that slot (FR-004,
    FR-005)._
11. **Where does the nemesis link go when the Ladder deck has no fix for that card?** The nemesis comes from all your 1v1 battles,
    not one deck. _Default: it opens the Ladder deck tab at the swap that answers the card. If there is none, the panel says
    "No swap for this card" and shows the first suggestion (FR-030)._
12. **What does the Clan tab do before F5 is built?** _Default: the tab bar shows only Today and Deck doctor until F5's Clan screen
    exists, so no tab leads nowhere (FR-002)._

## Clarifications

### Session 2026-12-27

Answered from issue #153, the F3 and F4 specs, `docs/playbook.md` and `docs/product/` only.

- Q: Which minimum samples apply? → A: F4's: 5 battles for a win rate and 6 for a card you lose to, with n beside every claim (F4
  FR-006) (FR-006).
- Q: How is "I lose to most" ranked? → A: By how far the loss rate with the card is above the overall loss rate, as in the
  playbook and F4 FR-008. The marker is that overall rate, in the same battles (FR-010).
- Q: How do I know which card to remove? → A: By F4 FR-016: never a win condition, never one whose removal opens another gap, and
  the closest in elixir to the card coming in (FR-016).
- Q: When does "today" start in the Deck doctor's war decks? → A: With the war day, worked out as in F3 FR-005, because the clan
  war panel counts decks by war day (FR-022).
- Q: Whose figures show? → A: The owner's, whoever is viewing (F3 FR-002, F4 FR-001) (FR-032).

## What this replaces

| Earlier rule                                                                   | Now                                                            |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| F4 FR-002, FR-003, FR-007, FR-009, FR-011, FR-012: which panels and views show | The two tabs below (question 3)                                |
| F4 FR-008: up to 10 cards                                                      | Up to 4 (FR-010)                                               |
| F4 FR-013: suggestions as sentences, from six checks                           | Swaps as pictures with short reasons, from two checks (FR-014) |
| F4 FR-015: unclassified cards listed in the "All decks" view                   | Named behind a tap on the chips (FR-018). Daily warnings stay  |
| F4 and F3 assumption: cards shown by name, without pictures                    | Shown as pictures, with the name as the text alternative       |
| F3 FR-001: panel order                                                         | FR-025                                                         |
| F3 FR-009: last 5 battles as chips only                                        | One row each, with more detail (FR-031)                        |
| F3 FR-010: both nemesis loss rates always visible                              | "X of Y lost" is visible and the overall rate is behind a tap  |
| F3 FR-011: every panel shows its fetch time                                    | Behind a tap; the "out of date" mark stays visible (FR-003)    |

Every other rule in F3 and F4 still applies, including how each figure is worked out, F4's minimum samples, its card-role list,
its evidence links and its daily jobs.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See how my Ladder deck is doing (Priority: P1)

As the owner, I want my main ladder deck, how it's doing and what beats it, all as pictures, so that I understand it at a
glance.

**Why this priority**: It is the main reason to open the Deck doctor, and every fix starts from it.

**Independent Test**: Load the tab over hand-made battles with known decks, results and opponent cards, and compare the deck,
figures and bars with those worked out by hand.

**Acceptance Scenarios**:

1. **Given** 60 ladder and Path of Legends battles, of which the last 50 have deck A 30 times and deck B 20 times, **When** the tab
   opens, **Then** deck A shows as 8 pictures, each with its elixir cost and level.
2. **Given** two decks played 25 times each in the last 50, **When** the tab opens, **Then** the one played most recently shows.
3. **Given** deck A has 34 stored ladder battles with 19 wins, **When** the tab opens, **Then** its win rate shows as 56%, n=34.
4. **Given** deck A has 4 stored ladder battles, **When** the tab opens, **Then** no win rate shows, only "4 of 5 battles".
5. **Given** deck A lost 50% overall (n=34) and 7 of 10 battles against Balloon, **When** the tab opens, **Then** Balloon's
   picture shows with a 70% bar, a marker at 50%, n=10 and a link to exactly those 10 battles.
6. **Given** a card met in 5 battles, all lost, **When** the tab opens, **Then** it is not listed.
7. **Given** 6 cards above the overall loss rate, each in 6 or more battles, **When** the tab opens, **Then** the 4 furthest above
   show, furthest first.
8. **Given** the deck's 10-day windows ending on the last 10 UK days hold 4, 5 and then more battles, **When** the trend shows,
   **Then** the first day is a gap and the line starts at the second.

---

### User Story 2 - Get a swap I can use (Priority: P1)

As the owner, I want one card out and one card in, with reasons, and a button that puts the new deck in the game, so that I can
try the fix straight away.

**Why this priority**: It turns the figures into something to do, and is what the redesign adds.

**Independent Test**: Give the rules hand-made decks, collections and results, and compare each swap, its reasons and the copy
link with those worked out by hand.

**Acceptance Scenarios**:

1. **Given** a deck with one card that hits air that loses 7 of 10 to Balloon and 50% overall (n=34), **When** the panel shows,
   **Then** the card in hits air, its level comes from the latest collection, and the reasons include "Hits air: 1 of 2, n=34"
   and "Balloon: 70% lost, n=10".
2. **Given** two owned cards that fill the gap, one at a higher level, **When** the panel shows, **Then** the higher one is
   suggested first.
3. **Given** two owned cards at the same level that fill the gap, **When** the panel shows, **Then** the one closer in elixir to
   the card it replaces is suggested first.
4. **Given** 3 suggestions, **When** "Next idea" is pressed three times, **Then** the second, the third and then the first show.
5. **Given** only 1 suggestion, **When** the panel shows, **Then** there is no "Next idea" button.
6. **Given** a swap, **When** "Copy new deck to Clash Royale" is pressed, **Then** the link opened is
   `https://link.clashroyale.com/deck/en?deck=` followed by the 8 card IDs of the new deck, separated by semicolons, with the card
   in taking the place of the card out.
7. **Given** a card loses 10 points above the overall rate but FR-015 has no answer for it, **When** the panel shows, **Then** it
   causes no swap.
8. **Given** no swap can be found, **When** the panel shows, **Then** it says "No swap found" with the number of battles checked,
   and no "Copy new deck" button.
9. **Given** the same stored data, **When** suggestions are worked out twice, **Then** they are identical.

---

### User Story 3 - Check my war decks (Priority: P1)

As the owner, I want my four war decks side by side with any shared card pointed out, so that I'm ready for the war day.

**Why this priority**: War decks can't share cards in the game, so a clash or a fix that causes one wastes time on a deadline.

**Independent Test**: Load the tab over hand-made war weeks with duels, edited decks and shared cards, and check the decks, banner,
figures and swaps.

**Acceptance Scenarios**:

1. **Given** 4 decks with 32 different cards used this war week, **When** the tab opens, **Then** the banner says "No card in two
   decks" and "32 different cards".
2. **Given** Zap in two of the 4 decks, **When** the tab opens, **Then** the banner shows Zap's picture, says it is in decks 1 and
   3, and counts 31 different cards.
3. **Given** no river race battle this war week, **When** the tab opens, **Then** last week's decks show, labelled "Last week".
4. **Given** a duel played with 3 decks, **When** the tab opens, **Then** all 3 are listed, and the duel counts in no win rate.
5. **Given** a deck edited in the week by one card, **When** the tab opens, **Then** only its latest version is listed.
6. **Given** a war deck used since the war day began, **When** the tab opens, **Then** it is marked as played today in words.
7. **Given** a deck's best card in is already in another of the four, **When** its fix shows, **Then** the next best card that is
   in none of the others is suggested.
8. **Given** the fix for deck 2, **When** "Copy deck 2 to Clash Royale" is pressed, **Then** the link holds deck 2 with the swap
   made.
9. **Given** a war deck with 3 single war battles, **When** it shows, **Then** it says "3 of 5 battles" and no rate.

---

### User Story 4 - See my day at a glance (Priority: P2)

As the owner, I want the Today screen as pictures, tiles and bars, so that I can read it in five seconds.

**Why this priority**: F3 already gives every main figure. This makes them quicker to read and adds a few.

**Independent Test**: Load the screen over hand-made war days, training days and battles, and compare every tile, bar and row
with the stored data.

**Acceptance Scenarios**:

1. **Given** 1 war deck used today, **When** the screen opens, **Then** 1 tile says played and 3 say to play, with the time left
   marked "about".
2. **Given** a training day, **When** the screen opens, **Then** the panel says "No war today" with no tiles or time, and the
   position and fame bars still show.
3. **Given** five clans in the race, **When** the screen opens, **Then** five fame bars show in race order, each with the clan's
   name and fame, with the owner's clan marked in words as well as colour.
4. **Given** 3 wins and 2 losses since midnight, **When** the screen opens, **Then** the ring shows 3 wins and 2 losses, with 5
   battles as its n.
5. **Given** Mega Knight is the nemesis with 6 of 8 lost, **When** the screen opens, **Then** its picture shows with "6 of 8 lost
   against it" and "last 30 days", linking to its fix.
6. **Given** a ladder win by 3 crowns to 1 against a Hog Rider deck for 30 trophies, **When** the screen opens, **Then** its row
   shows W, 3–1, Ladder, its UK time, Hog Rider's picture and +30.
7. **Given** a duel, a 2v2 or a boat battle in the last 5, **When** the screen opens, **Then** its row shows no win-condition
   picture and doesn't name one.
8. **Given** a battle with no trophy change stored, **When** the screen opens, **Then** its row shows a dash, not 0.

---

### User Story 5 - One look and one way around (Priority: P2)

As the owner, I want both screens to share one look and a tab bar, so that the app is quick to move around on my phone.

**Why this priority**: It ties the two screens together, but the figures work without it.

**Independent Test**: Open each screen on a phone-sized display and check the colours, fonts, tab bar, card pictures and taps, by
eye, by keyboard and with the automated accessibility check.

**Acceptance Scenarios**:

1. **Given** any screen, **When** it opens, **Then** the tab bar is at the bottom, marks the current tab, and covers no content.
2. **Given** a figure with a longer explanation, **When** its label is tapped or chosen by keyboard, **Then** the explanation
   opens, and closes again the same way.
3. **Given** a picture fails to load, **When** the card shows, **Then** its name shows in its place, with its cost and level.
4. **Given** a screen 360 pixels wide, **When** any screen opens, **Then** nothing needs sideways scrolling.

---

### Edge Cases

- **No ladder battles yet**: the Ladder tab says so, and shows no deck, figure or swap.
- **Fewer than 50 ladder battles**: the deck is chosen from those there are.
- **Fewer than 4 war decks used**: only those show, and the count of different cards covers only them.
- **No war battles this week or last**: the War decks tab says so.
- **A duel of only two rounds**: only its two decks count.
- **A boat battle without an 8-card deck** (such as defending): it adds no deck.
- **Every battle lost or won, or no card above the overall rate**: "What beats this deck" says so (F4).
- **A deck with a card not on the card-role list**: a missing item's chip says "can't check", and causes no swap (F4 FR-015).
- **A card with no fixed elixir cost** (such as Mirror): the badge shows "?", it is left out of the average, and it is never swapped
  in or out.
- **A card's picture address isn't stored yet, or failed its check**: the card shows by name.
- **A card's name isn't stored yet**: it shows as "Unknown card" (F4), and is never suggested.
- **The owner no longer has a deck card in the latest collection**: its level from the deck's latest battle shows.
- **The game isn't installed on the device**: the copy link opens the game's own web page.
- **An opponent deck with two listed win conditions**: the row shows the one that costs more elixir, then the lower card ID.
- **An opponent deck with none**: the row says "No win condition".
- **Two clans have equal fame**: they share a position (F3 FR-006), and the bars are the same length.
- **Every clan is on 0 fame**: the panel says the race hasn't started moving (F3), and shows no bars.
- **The phone is offline**: the screen says it can't load, and shows no saved figures as if they were current (F3, F4).

## Requirements _(mandatory)_

### Functional Requirements

**Look and layout**

- **FR-001**: Both screens MUST use one look:
  - background #0B1530; panels #16264A with 16-pixel rounded corners; gold accent #F5B83D; blue #4C8DFF for wins and orange #FF7A45
    for losses;
  - a chunky display font for headings and big numbers, and Inter for other text. Both MUST be free to use and served by the app
    itself, never by another site.

  Meaning MUST never depend on colour alone.

- **FR-002**: A tab bar MUST stay at the bottom of every screen, with Today, Deck doctor and Clan, and mark the current one. The Clan
  tab MUST appear only once F5's Clan screen exists.
- **FR-003**: Every number MUST have a short visible label, and n where it is a claim. Anything longer MUST sit behind a tap that
  also works by keyboard and screen reader. No screen may show a paragraph of text, except the fan-content notice in the footer.
  A panel's fetch time goes behind the tap. The "out of date" mark (F3 FR-011) and every "too few battles" message MUST stay
  visible.
- **FR-004**: A card MUST appear as its own picture as the game API serves it: never cropped, recoloured, filtered, tinted or
  redrawn (ADR-0003). It MUST have an elixir-cost badge and, where it is a particular card, its level; both are the app's own
  elements placed around or over the picture's edge, not changes to it. An opponent card that stands for many battles, such as the
  nemesis, has no single level, so it shows none. A card in an Evolution or Hero slot MUST show the API's picture for that slot,
  or the standard picture when there is none. Its name MUST be its text alternative, and show in its place when the picture can't
  load.
- **FR-005**: Pictures MUST load only from the game API's own picture host, over HTTPS. Loading one MUST give that host no referrer
  and no data about the owner beyond what any picture request carries. No other outside host may be allowed.

**Deck doctor: samples and evidence**

- **FR-006**: F4's rules on samples MUST apply to every claim (F4 FR-006): n beside it, and nothing shown or sent to the screen
  below its minimum: 5 battles for a win rate, and 6 for a card you lose to. In its place shows the number played and needed, such
  as "4 of 5 battles". A deck's figures MUST cover every stored battle with that deck that F4 FR-004 counts: ladder and Path of
  Legends battles for the Ladder deck, and single war battles for a war deck. The dates covered are behind a tap. Deck identity
  is F4's: the same 8 cards with the same Evolution and Hero slots.
- **FR-007**: Every claim, including each one quoted in a reason, MUST link to exactly the n battles counted (F4 FR-023).

**Deck doctor: Ladder deck**

- **FR-008**: The Deck doctor MUST have two tabs, Ladder deck and War decks, and open on Ladder deck. The Ladder deck is the one the
  owner used most in their last 50 counted ladder and Path of Legends battles; ties go to the one played most recently. It MUST
  show its 8 card pictures, its win rate and its average elixir.
- **FR-009**: The trend line MUST have one point for each of the last 10 UK days, including today: the deck's win rate over the 10
  UK days ending that day. A point with fewer than 5 battles MUST be a gap. The smallest and largest n among the points MUST show
  beside the line, and each point's own rate and n behind a tap and as text. With no point to show, it says how many battles are
  needed.
- **FR-010**: "What beats this deck" MUST list up to 4 opponent cards whose loss rate is above the deck's overall loss rate,
  furthest above first, using F4 FR-008's rule. Each MUST show its picture, loss rate as a number and a bar, a marker at the overall
  loss rate, n, and a link to its battles. The overall rate and its n MUST show once in the panel.
- **FR-011**: Levels MUST be shown on the scale the game shows, so that cards of different rarities compare: the highest maximum
  level of any card, minus the levels the card is below its own maximum. The owner's cards show the level in their latest profile
  snapshot.
- **FR-012**: A tap on the average elixir MUST show F4's comparison with top players' decks, with both n and the sample date (F4
  FR-019, FR-021). Archetype matchups, level gap, time pattern, win rate by mode and the list of all decks MUST leave the screen.

**Suggested swap**

- **FR-013**: The panel MUST show one suggestion at a time: the card out, an arrow and the card in, as pictures; the card in's level
  from the owner's collection; and up to 3 short reasons. "Next idea" MUST cycle through up to 3 suggestions and return to the
  first, and show which one it is, such as "1 of 3". Suggestions come from fixed rules. No AI may write, choose or reword them.
- **FR-014**: A swap MUST answer a check that fires, in this order:
  1. a gap in F4's coverage checks, other than the building, in F4 FR-010's order;
  2. an opponent card whose loss rate is 10 or more percentage points above the deck's overall rate and that FR-015 answers,
     largest difference first.

  When a card lost to is answered by the same role as a gap, the two MUST be joined in one suggestion. Each check that fires gives
  its best swap first. If that makes fewer than 3, the next best swaps for the same checks follow, in the same order. The same pair
  of cards MUST NOT be suggested twice.

- **FR-015**: The role that answers a card lost to MUST come from this table, using F4's card-role list and stored elixir costs. The
  first row that fits applies:

  | The card lost to                               | The card in must be                |
  | ---------------------------------------------- | ---------------------------------- |
  | Flies                                          | One that hits air                  |
  | A ground troop costing 5 or more elixir        | A tank killer                      |
  | Any other ground troop that is a win condition | A building, if the deck has none   |
  | Anything else                                  | No swap; it only shows in the list |

- **FR-016**: The two cards MUST be chosen by F4 FR-016, extended to give more than one choice:
  1. The card in fills the missing role, isn't in the deck, is in the owner's latest profile snapshot, and has a stored name and
     cost. Highest level first, on FR-011's scale; then the closest in elixir to the card it replaces; then the lower card ID.
  2. The card out is not a win condition, doesn't itself fill the role, and opens no other coverage gap when removed. The closest in
     elixir to the card in is chosen, then the lower card ID.
- **FR-017**: Each reason MUST be a fixed short template of at most 40 characters, not counting n: the gap filled, with the number
  of battles with the deck as its n; the loss rate against a card, with its n; or how the two cards' elixir compares. The first MUST
  be the check that fired, and at least one MUST quote n. The panel MUST word a swap as something to try, never as a promise.
- **FR-018**: Under the swap MUST be five chips: win condition, small spell, big spell, air defence with its count (such as "1 of
  2"), and building. Each MUST say in words or by symbol whether it is met or a gap for the current deck, using F4 FR-010's checks.
  Big spell is met by a big spell or a second small spell, and the chip says which. A missing building shows as a gap but causes no
  swap. When a card isn't on the card-role list, a missing item's chip says it can't be checked. A tap on a chip names the cards
  that meet it, and any not on the list.
- **FR-019**: "Copy new deck to Clash Royale" MUST open `https://link.clashroyale.com/deck/en?deck=` followed by the 8 card IDs of the
  deck with the shown swap made, separated by semicolons, and nothing else. The cards keep the order of the deck's latest battle,
  and the card in takes the place of the card out. The link gives the opened page no access to the app and no referrer. Beside the
  button MUST be a short note that the Evolution or Hero slot may need setting again in the game. The app MUST NOT change
  anything in the game itself.

**War decks**

- **FR-020**: The War decks tab MUST show up to 4 decks the owner used in river race battles of the current war week, or the last one
  until this week has a battle, labelled "This week" or "Last week". A war week is one river race, from its first training day to
  its last war day. The most recently used deck is chosen first, skipping any that shares 5 or more cards with one already chosen.
  They are numbered 1 to 4 in the order first used in the week, so that a number doesn't move when a deck is played again.
- **FR-021**: Decks MUST be taken from single war battles, from each round of a duel, and from boat battles with one 8-card deck.
  Only single war battles count in a win rate (F4 FR-004).
- **FR-022**: Each deck MUST show 8 small pictures, its win rate with n, and whether it has been played since the current war day
  began (F3 FR-005), in words. On a training day or with no race it says "No war today" once, above the decks.
- **FR-023**: A banner MUST say whether any card is in two or more of the decks shown, which card and which decks, and how many
  different cards the decks hold. A card counts as the same card whatever its slot.
- **FR-024**: Tapping a deck MUST show its fix in the same swap panel, with its chips. The card in MUST NOT be in any other war deck
  shown. The button reads "Copy deck N to Clash Royale" and follows FR-019; when there is no swap, it copies the deck as it is and
  says so.

**Today**

- **FR-025**: The Today screen MUST show, in this order: a header; clan war; since midnight; today's nemesis; last 5 battles; the
  latest headline; and the clan's UK rank with its movement. Each keeps F3's rules for its figures, empty states and failures.
- **FR-026**: The header MUST show today's date in the UK, the owner's trophies and the change since midnight UK time (F3 FR-007).
- **FR-027**: The clan war panel MUST show 4 deck tiles, as many marked played as decks used today and the rest marked to play;
  the time left in the war day, marked "about"; the clan's position; and one fame bar for each clan in the race, in position order,
  with the clan's name and its fame as a number, all on one scale starting at 0. The owner's clan MUST be highlighted and marked in
  words. The tiles are a count, and do not say which deck was played. Clan tags MUST NOT be sent to the screen.
- **FR-028**: Since midnight MUST be a ring of wins and losses, and draws when there are any, with each count as a number and the
  number of battles in the middle (F3 FR-008).
- **FR-029**: Today's nemesis MUST show the card's picture, "X of Y lost against it" and "last 30 days". The overall loss rate with
  its n MUST be behind a tap. The card is chosen by F3 FR-010.
- **FR-030**: The nemesis MUST link to the Ladder deck tab at the first suggestion that answers that card. When there is none, the
  tab MUST say "No swap for this card" and show the first suggestion.
- **FR-031**: Each of the last 5 battles MUST show W, L or D; crowns for each side; mode (Ladder, Path of Legends, War or Other); UK
  time, with the date when not today; the picture and level of the opponent's win-condition card; and the trophy change, or a dash
  when none is stored. The win condition comes from the card-role list, and shows only for battles with one 8-card deck a side.

**Data rules and notices**

- **FR-032**: Both screens MUST show the owner's figures, whoever is viewing. No screen, link or response may contain any player's
  name or tag, or an opponent's clan name or tag. The names of the clans in the owner's river race may show: F2 stores them for
  that use, and they are not personal data.
- **FR-033**: F4b MUST store only one new thing: for each card, the addresses of its standard, Evolution and Hero pictures, empty
  where the API gives none. They come from the same daily card-list fetch (F3 FR-016), and are updated when they change. An address
  MUST be stored only if it uses HTTPS and its host is exactly the API's picture host, `api-assets.clashroyale.com`. One that fails
  is left out and reported, and the rest of the card is stored. Any other new field needs a change to this spec. The pictures
  themselves, decks, figures and suggestions MUST NOT be stored.
- **FR-034**: F1's data rules MUST hold unchanged: every response validated before anything is stored (F1 FR-004); raw responses kept
  30 days for replay only (F1 FR-009, FR-010); invalid ones quarantined for 30 days (F1 FR-018); no other player's name, and no
  opponent's clan name or tag, stored in battles, and other players' tags deleted after 90 days (F1 FR-017). No figure may depend on
  another player's tag. Replay MUST NOT replace a newer picture address with an older one. Tests MUST use synthetic fixtures and
  MUST NOT call the real API.
- **FR-035**: The screens MUST read only stored data, and opening one MUST NOT call the game API. F4b adds no scheduled job, health
  check or secret. Every request MUST be authenticated like every other (constitution X), and the app stays read-only.
- **FR-036**: Every screen MUST carry the unofficial fan-content notice in its footer in every state (F3 FR-022), reachable above the
  tab bar. The game's name may be used in the copy buttons to say where the deck goes, but MUST NOT be in the app's name, page
  titles, manifest or domain.

### Key Entities _(include if feature involves data)_

- **Card** (F3 and F4, extended): Also holds the addresses of its standard, Evolution and Hero pictures. No personal data.
- **Ladder deck** (worked out, not stored): The deck used most in the last 50 ladder and Path of Legends battles.
- **War deck** (worked out, not stored): One of up to 4 decks used in a war week, with its number.
- **Suggestion** (worked out, not stored): A card out, a card in, the check it answers and up to 3 reasons, each with its battles.
- **Battle, profile snapshot, race snapshot, ranking record, headline, top-deck sample** (F1 to F4): Read, never changed.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: For hand-made battles covering every rule, 100% of decks, figures, swaps and reasons match those worked out by hand,
  including one battle below and exactly at each minimum sample.
- **SC-002**: No claim is shown below its minimum sample, and 100% of claims have n beside them and link to exactly n battles.
- **SC-003**: 100% of suggested cards are in the owner's collection, and none suggested for a war deck is in another war deck shown.
- **SC-004**: 100% of copy links hold exactly the 8 different card IDs of the deck shown, and the owner confirms on their phone that
  the game opens with those 8 cards.
- **SC-005**: The owner can say how many war decks are left, and what the Deck doctor suggests changing, within 5 seconds of each
  screen loading.
- **SC-006**: Each screen loads in under 2 seconds on a mid-range phone, with 5,000 of the owner's battles stored. Card pictures may
  arrive after that, without moving anything already on the screen.
- **SC-007**: Both screens meet WCAG 2.2 AA with no violations found by the automated check, and need no sideways scrolling at 360
  pixels wide.
- **SC-008**: No text on either screen is longer than two lines at 360 pixels wide, except the footer notice, a news headline and
  anything opened by a tap.
- **SC-009**: F4b's stored data holds no player's name or tag. The app makes no more game API calls a day than before, and still uses
  less than 50% of every free-tier daily limit.

## Assumptions

- F1 to F4 are built and running, and their stored data is the only source for both screens.
- The issue's "blue for wins and orange for losses" applies to rates, bars and the ring, not to the tab bar or buttons.
- River race battles on training days count towards the war week's decks, as the issue says "river race battles this war week".
- The deck tiles on Today come from the race data, and "played today" in the Deck doctor from stored battles. They are fetched at
  different times, so they can differ for up to about 15 minutes.
- Screens other than Today, the Deck doctor and its evidence lists keep their content; F5 and later features adopt this look in their
  own specs.
- The system-status panel stays below the Today panels (F3).
- F4's daily top-deck job, card-role list and "not classified" warnings carry on unchanged.
- The owner attaches the mockups to the issue. They contain no other player's name or tag, as the repository is public.
- The constitution's quality bars for deck-doctor code apply: at least 80% line coverage and a mutation score of at least 70%.

## Notes for the plan

- A stored duel holds the owner's cards for all rounds in one list. The plan checks that the list is in round order, 8 cards a round,
  so that it can be split into decks without storing anything new.
- The plan checks how the race period index marks the start of a new war week, against F2's fixtures and stored snapshots, and what
  applies when a gap in snapshots hides it.
- The security headers now allow pictures only from the app itself. FR-005 needs exactly one more host, and the threat model needs an
  update for it.
- The display font and Inter need a licence the licence check accepts, and a "Why this dependency" section if they come as packages.
- The playbook, `docs/product/vision.md` and the F3 and F4 specs still describe the earlier screens. The plan adds a task to point
  them here.
- Blue #4C8DFF on a #16264A panel has a contrast of 4.65 to 1, just above the 4.5 that WCAG AA needs for normal text. Any lighter
  panel shade would fail.
