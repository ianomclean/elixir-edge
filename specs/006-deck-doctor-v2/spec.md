# Feature Specification: Deck doctor v2 and Today redesign (F4b)

**Feature Branch**: `claude/vibrant-dirac-4tt4lr`

**Created**: 2026-12-27

**Status**: Ready

**Input**: Issue #153, "F4b Redesign: Deck doctor v2 and Today": "Rebuild the Deck doctor and restyle the Today screen to
match the mockups attached as pictures in a comment on this issue. Every number has a short label; longer explanations sit
behind a tap. No paragraphs of text." The issue holds the full brief.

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

These twelve could not be answered from those sources. The owner decided them on the spec PR, accepting the suggested default for
all but the first:

- Q: What applies where a mockup and the issue's text differ? → A: Decided by the owner: the mockup wins on look and layout, and
  the issue's text wins on rules and data.
- Q: Which battles do a deck's figures cover? → A: Every stored battle with that deck, as in F4: ladder and Path of Legends
  for the Ladder deck, single war battles for a war deck. The last 50 battles only choose the Ladder deck (FR-006, FR-008).
- Q: What happens to the F4 checks the issue doesn't mention? → A: Archetype matchups, level gap, time pattern, win rate by
  mode and the list of all decks leave the screen. The elixir comparison moves behind a tap on the average elixir (FR-012).
- Q: Which card answers a card I lose to? → A: The fixed table in FR-015. The owner later added its first row: a swarm is
  answered by a small spell, and is only a card whose every unit a small spell kills.
- Q: What is one point on the 10-day trend line? → A: The win rate over the 10 UK days ending that day, or a gap when it has fewer
  than 5 battles (FR-009).
- Q: How do the five chips fit F4's checks? → A: F4's checks decide. A second small spell meets "big spell", a missing building
  never causes a swap, and a missing tank killer has no chip but can cause one (FR-018).
- Q: Which four war decks show if more than four were used? → A: The most recently used first, skipping any that shares 5 or more
  cards with one already chosen (FR-020).
- Q: Do decks used in duels and boat battles count as war decks? → A: Yes for the decks, the cards and "played today"; no for the
  win rate (FR-021).
- Q: What do the fame bars show during a war day? → A: The stored fame, with its fetch time, although it may only rise when
  the day closes (FR-027).
- Q: Where do card pictures load from, and which one shows for an Evolution or Hero slot? → A: Straight from the game's picture
  server, with only the addresses stored. The slot's own picture shows (FR-004, FR-005, FR-033).
- Q: Where does the nemesis link go when the Ladder deck has no fix for that card? → A: To the Ladder deck tab, which says
  "No swap for this card" and shows the first suggestion (FR-030).
- Q: What does the Clan tab do before F5 is built? → A: It doesn't show until F5's Clan screen exists (FR-002).
- Q: Which war deck's fix shows when the tab opens? → A: Decided by the owner after the mockups: the deck with the lowest win
  rate among those with at least 5 battles or, if none has 5, the first deck that has a swap (FR-024).
- Q: Which of several owned cards that fill a gap comes first? → A: Decided by the owner after the mockups: the one with the
  best win rate among sampled top players' decks with the same win condition, from at least 20 battles, then level, then elixir
  (FR-016). F4's sample holds no win rates, so its daily job also counts them (FR-038).

## The mockups

The owner supplied three mockups on 2026-12-27: Ladder deck, War decks and Today. The requirements below describe their look and
layout, so that the spec can be followed without them. Their figures, names and coloured card shapes are examples; real cards show
as pictures.

Where a mockup shows something the rules don't allow, the rule wins, as the owner decided:

| In a mockup                                                           | What the app does                                                       |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Lava Hound listed from 5 battles, and a nemesis from 4                | Nothing shows from fewer than 6 (FR-006)                                |
| Air defence marked as a gap with 2 cards                              | 2 cards meet the check, as in F4 (FR-018)                               |
| The card to take out is dimmed                                        | Its picture is unmodified; "Take out" and the outline mark it (FR-004)  |
| One loss rate for two cards together                                  | Each rate is for one card, so that it links to its own battles (FR-017) |
| Barbarian Barrel, a small spell, taken out for Arrows, another one    | The card out never fills the missing role itself, as in F4 (FR-016)     |
| No n for the average loss rate or the trend line                      | Both show n (FR-009, FR-010)                                            |
| No "last 30 days" on the nemesis, and no battle count under the ring  | Both show, as F3 requires (FR-028, FR-029)                              |
| "Ends in 5h 12m"                                                      | "Ends in about 5h 12m", as the time is worked out (FR-027)              |
| No note about Evolution and Hero slots, and no label on the fame bars | Both show, as the issue requires (FR-019, FR-027)                       |
| A Clan tab                                                            | It joins the bar once F5's Clan screen exists (FR-002)                  |

## What this replaces

| Earlier rule                                                                   | Now                                                                |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| F4 FR-002, FR-003, FR-007, FR-009, FR-011, FR-012: which panels and views show | The two tabs below (FR-012)                                        |
| F4 FR-008: up to 10 cards                                                      | Up to 4 (FR-010)                                                   |
| F4 FR-013: suggestions as sentences, from six checks                           | Swaps as pictures with short reasons, from two checks (FR-014)     |
| F4 FR-016: the highest level comes in first                                    | Top players' win rate first, where there is enough (FR-016)        |
| F4 FR-019: what a top-player sample stores                                     | Also battles and wins per card, without players (FR-038)           |
| F4 FR-014: seven card roles                                                    | Eight, with "swarm" added (FR-015)                                 |
| F4 FR-015: unclassified cards listed in the "All decks" view                   | Named behind a tap on the chips (FR-018). Daily warnings stay      |
| F4 and F3 assumption: cards shown by name, without pictures                    | Shown as pictures, with the name as the text alternative           |
| F3 FR-001: panel order                                                         | FR-025                                                             |
| F3 FR-009: last 5 battles as chips only                                        | One row each, with more detail (FR-031)                            |
| F3 FR-010: both nemesis loss rates always visible                              | "X of Y lost" is visible and the overall rate is behind a tap      |
| F3 FR-012: rank movement in words                                              | An arrow and a number, with the words as text alternative (FR-037) |
| F3 FR-011: every panel shows its fetch time                                    | Behind a tap; the "out of date" mark stays visible (FR-003)        |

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

1. **Given** 60 ladder and Path of Legends battles, of which the last 50 have deck A 30 times and deck B 20 times, **When**
   the tab opens, **Then** deck A shows as 8 pictures, each with its elixir cost and level.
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

1. **Given** a deck with one card that hits air that loses 7 of 10 to Balloon and 50% overall (n=34), **When** the panel
   shows, **Then** the card in hits air, its level comes from the latest collection, and the reasons say that only 1 card
   hits air (34 battles) and that 70% of 10 battles against Balloon were lost, against 50% overall.
2. **Given** two owned cards that fill the gap, neither with 20 sampled battles, one at a higher level, **When** the panel
   shows, **Then** the higher one is suggested first.
3. **Given** two owned cards at the same level that fill the gap, neither with 20 sampled battles, **When** the panel shows,
   **Then** the one closer in elixir to the card it replaces is suggested first.
4. **Given** 3 suggestions, **When** the next-idea button is pressed three times, **Then** the second, the third and then the
   first show.
5. **Given** only 1 suggestion, **When** the panel shows, **Then** there is no button for the next idea.
6. **Given** a swap, **When** "Copy new deck to Clash Royale" is pressed, **Then** the link opened is
   `https://link.clashroyale.com/deck/en?deck=` followed by the 8 card IDs of the new deck, separated by semicolons, with the card
   in taking the place of the card out.
7. **Given** a card loses 10 points above the overall rate but FR-015 has no answer for it, **When** the panel shows, **Then** it
   causes no swap.
8. **Given** no swap can be found, **When** the panel shows, **Then** it says "No swap found" with the number of battles checked,
   and no "Copy new deck" button.
9. **Given** the same stored data, **When** suggestions are worked out twice, **Then** they are identical.
10. **Given** a deck that loses 7 of 10 battles to Goblin Gang, a swarm, and 50% overall, **When** the panel shows, **Then** the
    card in is a small spell, and a reason says that 70% of 10 battles against Goblin Gang were lost, against 50% overall.
11. **Given** a deck that loses most to Minion Horde, which is a swarm and also flies, **When** the panel shows, **Then** the
    card in is a small spell, because the swarm row comes first.
12. **Given** a deck that loses most to a swarm and already has a small spell, **When** the panel shows, **Then** the card in is
    a small spell not in the deck, and the one in the deck is not the card taken out. **Given** the owner has no other small
    spell, **Then** the swarm causes no swap.
13. **Given** a swarm met in 5 battles, all lost, **When** the panel shows, **Then** it causes no swap.
14. **Given** a deck that loses most to Barbarians, which are 5 units but survive every small spell, **When** the panel shows, **Then**
    they are not a swarm, and the card in is a tank killer, as for any ground troop costing 5 or more elixir.
15. **Given** a deck that loses most to Graveyard, which spawns Skeletons over time, **When** the panel shows, **Then** it is not a
    swarm and causes no swap.
16. **Given** a Hog Rider deck with a gap that Tesla (level 13) and Musketeer (level 14) fill, and sampled Hog Rider decks that
    won 58% of 60 battles with Tesla and 51% of 80 with Musketeer, **When** the panel shows, **Then** Tesla is suggested first,
    and a reason says "Top players: 58% win, n=60".
17. **Given** the same, but Tesla has only 19 sampled battles, **When** the panel shows, **Then** Musketeer is suggested first,
    and Tesla's idea shows no top-player reason. **Given** Tesla has exactly 20, **Then** Tesla is first again.
18. **Given** Tesla has 60 sampled battles in Golem decks and none in Hog Rider decks, **When** a Hog Rider deck's panel shows,
    **Then** Tesla counts as having no sampled battles.
19. **Given** no complete sample, or a deck with no win condition, **When** the panel shows, **Then** cards are ranked by level
    and then elixir, with no top-player reason.
20. **Given** two cards with the same top-player win rate, **When** the panel shows, **Then** the one at the higher level is
    first.
21. **Given** the last complete sample is more than 48 hours old, **When** a top-player reason shows, **Then** it is marked "out
    of date".

---

### User Story 3 - Check my war decks (Priority: P1)

As the owner, I want my four war decks side by side with any shared card pointed out, so that I'm ready for the war day.

**Why this priority**: War decks can't share cards in the game, so a clash or a fix that causes one wastes time on a deadline.

**Independent Test**: Load the tab over hand-made war weeks with duels, edited decks and shared cards, and check the decks, banner,
figures and swaps.

**Acceptance Scenarios**:

1. **Given** 4 decks with 32 different cards used this war week, **When** the tab opens, **Then** the banner says "No card is
   used in two decks · 32 different cards".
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
10. **Given** decks 1 to 4 with 64% of 14, 54% of 13, 33% of 12 and 0% of 4 battles won, **When** the tab opens, **Then** deck 3
    is selected and its fix shows, because deck 4 has fewer than 5 battles.
11. **Given** no deck has 5 battles, deck 1 has no swap and deck 2 has one, **When** the tab opens, **Then** deck 2 is selected
    and its fix shows.
12. **Given** deck 3 is selected, **When** deck 1 is tapped, **Then** deck 1 is selected in its place and its fix shows.

---

### User Story 4 - See my day at a glance (Priority: P2)

As the owner, I want the Today screen as pictures, tiles and bars, so that I can read it in five seconds.

**Why this priority**: F3 already gives every main figure. This makes them quicker to read and adds a few.

**Independent Test**: Load the screen over hand-made war days, training days and battles, and compare every tile, bar and row
with the stored data.

**Acceptance Scenarios**:

1. **Given** 1 war deck used today, **When** the screen opens, **Then** tile 1 says "Played", tiles 2 to 4 say "To play", and
   the time left is marked "about".
2. **Given** a training day, **When** the screen opens, **Then** the panel says "No war today" with no tiles or time, and the
   position and fame bars still show.
3. **Given** five clans in the race, **When** the screen opens, **Then** five fame bars show in race order, each with the
   clan's name and fame, with the owner's clan named "Your clan" and in gold.
4. **Given** 3 wins and 2 losses since midnight, **When** the screen opens, **Then** the ring shows "3–2", with "3 won · 2
   lost · 5 battles" under it.
5. **Given** Mega Knight is the nemesis with 6 of 8 lost, **When** the screen opens, **Then** its picture shows with "6 of 8
   battles lost against it" and "last 30 days", and "See the fix" opens its fix.
6. **Given** a ladder win by 3 crowns to 1 against a Hog Rider deck for 30 trophies, **When** the screen opens, **Then** its
   row shows W, "3–1 · Ladder", its UK time, "vs Hog Rider" with its picture, and +30.
7. **Given** a duel, a 2v2 or a boat battle in the last 5, **When** the screen opens, **Then** its row shows no win-condition
   picture and doesn't name one.
8. **Given** a battle with no trophy change stored, **When** the screen opens, **Then** the trophy change is left empty, never 0.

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

- **The selected war deck is tapped again**: it stays selected.
- **Two war decks tie for the lowest win rate**: the one with the lower number is selected.
- **The war deck with the lowest win rate has no swap**: it is still selected, and its panel says "No swap found".
- **Some cards that fill a gap have 20 sampled battles and others don't**: those with a rate come first, however low it is.
- **No war deck has 5 battles or a swap**: deck 1 is selected, and its panel says "No swap found".
- **No ladder battles yet**: the Ladder tab says so, and shows no deck, figure or swap.
- **Fewer than 50 ladder battles**: the deck is chosen from those there are.
- **Fewer than 4 war decks used**: only those show, and the count of different cards covers only them.
- **No war battles this week or last**: the War decks tab says so.
- **A duel of only two rounds**: only its two decks count.
- **A boat battle without an 8-card deck** (such as defending): it adds no deck.
- **Every battle lost or won, or no card above the overall rate**: "What beats this deck" says so (F4).
- **A deck with a card not on the card-role list**: a missing item's chip says "can't check", and causes no swap (F4 FR-015).
- **A card with no fixed elixir cost** (such as Mirror): the badge shows "?", it is left out of the average, and it is never
  swapped in or out.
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
  - background #0B1530; panels #16264A with 16-pixel rounded corners; darker insets #0F1C3C inside panels, for figure tiles,
    battle rows and bar tracks; gold accent #F5B83D; blue #4C8DFF for wins and orange #FF7A45 for losses; green #7ED0A0 for
    what is met, what to put in and upward moves; magenta #D33FD6 for elixir badges;
  - text in a lighter tint of blue or orange where the plain colour is too dark to read on its background;
  - a chunky display font for screen titles and big numbers, and Inter for other text, bold for panel titles. Both MUST be free to
    use and served by the app itself, never by another site.

  Meaning MUST never depend on colour alone.

- **FR-002**: A tab bar MUST stay at the bottom of every screen, with an icon and a name for each of Today, Deck doctor and
  Clan, and the current one in gold and marked for screen readers. The Clan tab MUST appear only once F5's Clan screen
  exists.
- **FR-003**: Every number MUST have a short visible label, and n where it is a claim. Anything longer MUST sit behind a tap that
  also works by keyboard and screen reader. No screen may show a paragraph of text, except the fan-content notice in the footer.
  A panel's fetch time goes behind the tap. The "out of date" mark (F3 FR-011) and every "too few battles" message MUST stay
  visible.
- **FR-004**: A card MUST appear as its own picture as the game API serves it: never cropped, recoloured, filtered, tinted or
  redrawn (ADR-0003). It MUST have an elixir-cost badge and, where it is a particular card, its level; both are the app's own
  elements, not changes to the picture: the badge is a round magenta one over the top left corner, and the level is written
  underneath. Small pictures (war decks, "What beats this deck" and the last 5 battles) and the pictures in a swap leave out
  the badge, and small ones the level too; both are behind a tap. An opponent card that stands for many battles, such as the
  nemesis, has no single level, so it shows none. An outline or a tag may mark a card, but it MUST NOT be dimmed. A card in
  an Evolution or Hero slot MUST show the API's picture for that slot, or the standard picture when there is none. Its name
  MUST be its text alternative, and show in its place when the picture can't load.
- **FR-005**: Pictures MUST load only from the game API's own picture host, over HTTPS. Loading one MUST give that host no
  referrer and no data about the owner beyond what any picture request carries. No other outside host may be allowed.

**Deck doctor: samples and evidence**

- **FR-006**: F4's rules on samples MUST apply to every claim (F4 FR-006): n beside it, written as a number of battles, such as
  "14 battles", and nothing shown or sent to the screen below its minimum: 5 battles for a win rate, 6 for a card you lose to,
  and 20 for a card's win rate among top players. In its place shows the number played and needed, such as "4 of 5 battles". A
  deck's figures MUST cover every stored battle with that deck that F4 FR-004 counts: ladder and Path of Legends battles for the
  Ladder deck, and single war battles for a war deck. The dates covered are behind a tap. Deck identity is F4's: the same 8
  cards with the same Evolution and Hero slots.
- **FR-007**: Every claim, including each one quoted in a reason, MUST link to exactly the n battles counted (F4 FR-023).
  Figures from the top-player sample are the only exception: they show n and the sample date.

**Deck doctor: Ladder deck**

- **FR-008**: The Deck doctor MUST have two tabs, Ladder deck and War decks, and open on Ladder deck. The Ladder deck is the
  one the owner used most in their last 50 counted ladder and Path of Legends battles; ties go to the one played most
  recently. Its panel MUST show, from the top:
  1. its name, made of its win-condition card and average elixir, such as "Hog Rider 2.6", and how many of those battles it
     was used in, such as "42 of your last 50 ladder battles";
  2. its 8 card pictures, in two rows of four, with the card FR-013 suggests taking out outlined in orange and tagged "Swap";
  3. three tiles: win rate with n, average elixir, and the trend line labelled "last 10 days".

  A deck with two win conditions is named after the one that costs more elixir, then the lower card ID; one with none is named "No
  win condition".

- **FR-009**: The trend line MUST have one point for each of the last 10 UK days, including today: the deck's win rate over the 10
  UK days ending that day. A point with fewer than 5 battles MUST be a gap. The smallest and largest n among the points MUST show
  beside the line, and each point's own rate and n behind a tap and as text. With no point to show, it says how many battles are
  needed.
- **FR-010**: "What beats this deck" MUST list up to 4 opponent cards whose loss rate is above the deck's overall loss rate,
  furthest above first, using F4 FR-008's rule. Each MUST show its picture and name, its loss rate as a number such as "71%
  lost" and as an orange bar, a marker on the bar at the overall loss rate, and "14 battles · tap to see them", which links
  to those battles. The panel's heading MUST show the overall rate and its n, such as "your average: 46% lost · 42 battles".
- **FR-011**: Levels MUST be shown on the scale the game shows, so that cards of different rarities compare: the highest maximum
  level of any card, minus the levels the card is below its own maximum. The owner's cards show the level in their latest profile
  snapshot.
- **FR-012**: A tap on the average elixir MUST show F4's comparison with top players' decks, with both n and the sample date (F4
  FR-019, FR-021). Archetype matchups, level gap, time pattern, win rate by mode and the list of all decks MUST leave the screen.

**Suggested swap**

- **FR-013**: The panel MUST have a gold outline and show one suggestion at a time: the card out, marked "Take out"; an
  arrow; the card in, outlined in green and marked "Put in" with its level from the owner's collection; up to 3 short reasons
  as a list; and a gold copy button across the panel. A button at the top, such as "Idea 1 of 3 · next", MUST cycle through
  up to 3 suggestions and return to the first. It doesn't show when there is only one. Suggestions come from fixed rules. No
  AI may write, choose or reword them.
- **FR-014**: A swap MUST answer a check that fires, in this order:
  1. a gap in F4's coverage checks, other than the building, in F4 FR-010's order;
  2. an opponent card whose loss rate is 10 or more percentage points above the deck's overall rate and that FR-015 answers,
     largest difference first.

  When a card lost to is answered by the same role as a gap, the two MUST be joined in one suggestion. Each check that fires
  gives its best swap first. If that makes fewer than 3, the next best swaps for the same checks follow, in the same order.
  The same pair of cards MUST NOT be suggested twice.

- **FR-015**: The role that answers a card lost to MUST come from this table, using F4's card-role list, with the role "swarm"
  added, and stored elixir costs. The first row that fits applies:

  | The card lost to                               | The card in must be                |
  | ---------------------------------------------- | ---------------------------------- |
  | Is a swarm                                     | A small spell                      |
  | Flies                                          | One that hits air                  |
  | A ground troop costing 5 or more elixir        | A tank killer                      |
  | Any other ground troop that is a win condition | A building, if the deck has none   |
  | Anything else                                  | No swap; it only shows in the list |

  A card is a swarm only when it deploys 3 or more units at once, and one small spell, by the card-role list's own rule, kills
  every one of those units at equal level. A shield takes the whole of the hit that breaks it. Spawners, buildings and cards with
  a unit that no small spell kills are not swarms. The role is given in the card-role list, which the owner approves by PR (F4
  FR-014). It adds no coverage check and no chip.

- **FR-016**: The two cards MUST be chosen by F4 FR-016, extended to give more than one choice:
  1. The card in fills the missing role, isn't in the deck, is in the owner's latest profile snapshot, and has a stored name and
     cost. When several fit, they are ranked by:
     - win rate in the latest complete top-player sample, among decks with the same win condition (FR-038), highest first,
       compared before rounding. Cards with fewer than 20 sampled battles there have no rate, and come after those that do;
     - then the highest level, on FR-011's scale; then the closest in elixir to the card it replaces; then the lower card ID.

     The deck's win condition is the one it is named after (FR-008). A deck with none uses no top-player rate.

  2. The card out is not a win condition, doesn't itself fill the role, and opens no other coverage gap when removed. The
     closest in elixir to the card in is chosen, then the lower card ID.
- **FR-017**: Each reason MUST be a fixed template of at most 80 characters, not counting card names. There are four kinds:
  1. the check that fired, quoting n: always the first. For a card lost to, its loss rate, n and the overall rate, such as
     "You lost 71% of 14 battles against Balloon, against 46% overall";
  2. what the card in does, from the card-role list and F4's checks, such as "Only 1 of your cards hits air. Tesla does, and is a
     building like Cannon";
  3. the two cards' levels, and the deck's average elixir before and after, such as "Your Tesla is level 14, the same as Cannon.
     Deck goes from 2.6 to 2.75 elixir";
  4. the card in's top-player win rate, exactly as "Top players: X% win, n=N", when it has one (FR-016). It MUST NOT show below
     20 sampled battles. A tap shows the sample's date and the win condition, and a sample over 48 hours old is marked "out of
     date" (F4 FR-021).

  At most three show: the check, or both when a suggestion joins two (FR-014); then kind 4 when there is one; then kind 3; then
  kind 2, as far as there is room. Each rate MUST be for one card. Each of the owner's rates links to its battles; kind 4
  doesn't, as no top player's battle is stored (F4 FR-023). A coverage gap's n is the number of battles with the deck. An
  average elixir shows at most two decimal places. The panel MUST word a swap as something to try, never as a promise.

- **FR-018**: On the Ladder deck tab, under the swap panel, MUST be five chips: win condition, small spell, big spell, air
  defence with its count (such as "1 of 2"), and building. Each MUST be green with a tick when met, or orange with an
  exclamation mark when a gap, for the current deck by F4 FR-010's checks, with "met" or "gap" for screen readers. Big spell
  is met by a big spell or a second small spell, and the chip says which. A missing building shows as a gap but causes no
  swap. When a card isn't on the card-role list, a missing item's chip says it can't be checked. A tap on a chip names the
  cards that meet it, and any not on the list.
- **FR-019**: "Copy new deck to Clash Royale" MUST open `https://link.clashroyale.com/deck/en?deck=` followed by the 8 card
  IDs of the deck with the shown swap made, separated by semicolons, and nothing else. The cards keep the order of the deck's
  latest battle, and the card in takes the place of the card out. The link gives the opened page no access to the app and no
  referrer. Under the button MUST be a short note that the Evolution or Hero slot may need setting again in the game. The app
  MUST NOT change anything in the game itself.

**War decks**

- **FR-020**: The War decks tab MUST show up to 4 decks the owner used in river race battles of the current war week, or the
  last one until this week has a battle, labelled "This week" or "Last week". A war week is one river race, from its first
  training day to its last war day. The most recently used deck is chosen first, skipping any that shares 5 or more cards
  with one already chosen. They are numbered 1 to 4 in the order first used in the week, so that a number doesn't move when a
  deck is played again.
- **FR-021**: Decks MUST be taken from single war battles, from each round of a duel, and from boat battles with one 8-card deck.
  Only single war battles count in a win rate (F4 FR-004).
- **FR-022**: Each deck MUST have its own panel, headed with its number and win-condition card, such as "Deck 1 · Royal
  Giant" (named as in FR-008), and its win rate with n, such as "64% won · 14 battles", in blue at 50% or more and orange
  below. Under that MUST be 8 small pictures in one row, then "Played today" or "Not played yet today", counted from the
  start of the current war day (F3 FR-005). On a training day or with no race it says "No war today" once, above the decks.
- **FR-023**: A banner above the decks MUST say whether any card is in two or more of the decks shown, and how many different
  cards the decks hold, such as "No card is used in two decks · 32 different cards", in green with a tick. When a card is
  shared, it is orange with an exclamation mark and shows the card and its decks. A card counts as the same card whatever its
  slot.
- **FR-024**: One deck MUST always be selected: outlined in gold, with the card to take out outlined in orange, and its fix
  under the decks in the same swap panel, titled "Fix for deck N". The tab opens with the deck that has the lowest win rate
  among those with at least 5 battles, compared before rounding; or, if none has 5, the first deck by number that has a swap;
  or, if none has a swap, deck 1. Tapping another deck MUST select it instead and bring its fix into view. The chips don't show
  on this tab. The card in MUST NOT be in any other war deck shown. The button reads "Copy deck N to Clash Royale" and follows
  FR-019; when there is no swap, it copies the deck as it is and says so.

**Today**

- **FR-025**: The Today screen MUST show, in this order: a header; clan war; since midnight and today's nemesis, side by
  side; last 5 battles; the latest headline; and the clan's UK rank with its movement. Each keeps F3's rules for its figures,
  empty states and failures.
- **FR-026**: The header MUST show today's date in the UK above the title "Today", and on the right the owner's trophies in
  large gold numbers with the change since midnight UK time under them, such as "▲ 54 trophies today", pointing up in green
  or down in orange (F3 FR-007).
- **FR-027**: The clan war panel MUST show, from the top:
  1. the time left in the war day, such as "Ends in about 5h 12m";
  2. 4 tiles numbered 1 to 4: as many marked "Played" and muted as decks used today, and the rest marked "To play" in gold.
     They are a count, and do not say which deck was played;
  3. one line with the decks left and the clan's position, such as "2 war decks left today. Clan is 2nd of 5 in the river race";
  4. under the label "Fame", one bar for each clan in the race, in position order, with its name and its fame as a number.
     The bars share one scale from 0 to the highest fame. The owner's clan is named "Your clan" and shown in gold.

  Clan tags MUST NOT be sent to the screen.

- **FR-028**: Since midnight MUST be a ring, blue for wins and orange for losses, with the score in the middle, such as
  "6–3", and under it "6 won · 3 lost · 9 battles", with draws when there are any (F3 FR-008).
- **FR-029**: Today's nemesis MUST show the card's picture, "X of Y" as a large number, "battles lost against it", "last 30
  days" and a "See the fix" link. The overall loss rate with its n MUST be behind a tap. The card is chosen by F3 FR-010.
- **FR-030**: "See the fix" MUST open the Ladder deck tab at the first suggestion that answers that card. When there is none, the
  tab MUST say "No swap for this card" and show the first suggestion.
- **FR-031**: Each of the last 5 battles MUST be one row: a badge with W on blue, L on orange or D on a neutral colour; the
  crowns for each side and the mode (Ladder, Path of Legends, War or Other), such as "3–1 · Ladder"; the UK time, with the
  date when not today, and the opponent's win condition, such as "18:42 · vs Golem"; that card's small picture; and the
  trophy change, such as "+31". When no change is stored, its place is left empty. The win condition comes from the card-role
  list, and shows only for battles with one 8-card deck a side.
- **FR-037**: The headline panel MUST show a news icon, "News" with the post's date, and the headline as a link (F3 FR-017).
  The UK rank panel MUST show "Clan UK rank", the rank as a large number such as "#184", and its movement as an arrow with
  the number of places. Its other states, such as not listed or new on the list, are in words (F3 FR-012). Every arrow on the
  screen MUST have "up" or "down" as its text alternative.

**Data rules and notices**

- **FR-032**: Both screens MUST show the owner's figures, whoever is viewing. No screen, link or response may contain any player's
  name or tag, or an opponent's clan name or tag. The names of the clans in the owner's river race may show: F2 stores them for
  that use, and they are not personal data.
- **FR-033**: F4b MUST store only two new things: the counts in FR-038 and, for each card, the addresses of its standard,
  Evolution and Hero pictures, empty where the API gives none. The addresses come from the same daily card-list fetch (F3 FR-016), and
  are updated when they change. An address MUST be stored only if it uses HTTPS and its host is exactly the API's picture host,
  `api-assets.clashroyale.com`. One that fails is left out and reported, and the rest of the card is stored. Any other new field
  needs a change to this spec. The pictures themselves, and the owner's decks, figures and suggestions MUST NOT be stored.
- **FR-038**: F4's daily top-deck job MUST also store in each sample, for each pair of a win condition and another card used in
  the same sampled deck: the two card IDs, the number of battles and the number won. They come from the battle logs the job
  already reads, with no more game API calls. Every Path of Legends battle in a log with one 8-card deck a side counts, once for
  each sampled player in it, for that player's deck. A draw counts as a battle but not a win (F4 FR-004). F4's rules on batches,
  complete samples and keeping only the latest apply (F4 FR-019 to FR-021). No player's tag, name, deck or battle may be stored
  with them.
- **FR-034**: F1's data rules MUST hold unchanged: every response validated before anything is stored (F1 FR-004); raw
  responses kept 30 days for replay only (F1 FR-009, FR-010); invalid ones quarantined for 30 days (F1 FR-018); no other
  player's name, and no opponent's clan name or tag, stored in battles, and other players' tags deleted after 90 days (F1
  FR-017). No figure may depend on another player's tag. Replay MUST NOT replace a newer picture address with an older one.
  Tests MUST use synthetic fixtures and MUST NOT call the real API.
- **FR-035**: The screens MUST read only stored data, and opening one MUST NOT call the game API. F4b adds no scheduled job,
  health check or secret. Every request MUST be authenticated like every other (constitution X), and the app stays read-only.
- **FR-036**: Every screen MUST carry the unofficial fan-content notice in its footer in every state (F3 FR-022), reachable
  above the tab bar. The game's name may be used in the copy buttons to say where the deck goes, but MUST NOT be in the app's
  name, page titles, manifest or domain.

### Key Entities _(include if feature involves data)_

- **Card** (F3 and F4, extended): Also holds the addresses of its standard, Evolution and Hero pictures. No personal data.
- **Ladder deck** (worked out, not stored): The deck used most in the last 50 ladder and Path of Legends battles.
- **War deck** (worked out, not stored): One of up to 4 decks used in a war week, with its number.
- **Suggestion** (worked out, not stored): A card out, a card in, the check it answers and up to 3 reasons, each with its battles.
- **Top-deck sample** (F4, extended): Also holds battles and wins per win condition and card. No personal data. Only the latest
  is kept.
- **Battle, profile snapshot, race snapshot, ranking record, headline** (F1 to F4): Read, never changed.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: For hand-made battles covering every rule, 100% of decks, figures, swaps and reasons match those worked out by hand,
  including one battle below and exactly at each minimum sample.
- **SC-002**: No claim is shown below its minimum sample, and 100% of claims have n beside them and, except for top-player
  figures, link to exactly n battles.
- **SC-003**: 100% of suggested cards are in the owner's collection, and none suggested for a war deck is in another war deck
  shown.
- **SC-004**: 100% of copy links hold exactly the 8 different card IDs of the deck shown, and the owner confirms on their
  phone that the game opens with those 8 cards.
- **SC-005**: The owner can say how many war decks are left, and what the Deck doctor suggests changing, within 5 seconds of each
  screen loading.
- **SC-006**: Each screen loads in under 2 seconds on a mid-range phone, with 5,000 of the owner's battles stored. Card
  pictures may arrive after that, without moving anything already on the screen.
- **SC-007**: Both screens meet WCAG 2.2 AA with no violations found by the automated check, and need no sideways scrolling at 360
  pixels wide.
- **SC-008**: No text on either screen is longer than three lines at 360 pixels wide, except the footer notice, a news
  headline and anything opened by a tap.
- **SC-009**: F4b's stored data holds no player's name or tag. The app makes no more game API calls a day than before, and
  still uses less than 50% of every free-tier daily limit.

## Assumptions

- F1 to F4 are built and running, and their stored data is the only source for both screens.
- Green, magenta and the darker insets are not in the issue's list of colours; they are measured from the mockups.
- River race battles on training days count towards the war week's decks, as the issue says "river race battles this war week".
- The deck tiles on Today come from the race data, and "played today" in the Deck doctor from stored battles. They are fetched at
  different times, so they can differ for up to about 15 minutes.
- Screens other than Today, the Deck doctor and its evidence lists keep their content; F5 and later features adopt this look
  in their own specs.
- The system-status panel stays below the Today panels (F3).
- F4's daily top-deck job keeps its schedule, players and API calls, and gains only FR-038's counts. Until its first run after
  release, cards are ranked by level and then elixir.
- The clan names in the mockup are examples, and are not used in code or tests unless they are synthetic.
- The constitution's quality bars for deck-doctor code apply: at least 80% line coverage and a mutation score of at least 70%.

## Notes for the plan

- FR-038 needs a migration, and `docs/architecture/` updated for the new counts. The plan checks how many battles a day's sample
  gives: a rare win condition may seldom reach 20 with one card.
- From the security reviewer agent on the spec PR: the plan names how FR-019's copy link gives the opened page no referrer and no
  access to the app, tests it, and checks that the security headers allow the link to open.
- A stored duel holds the owner's cards for all rounds in one list. The plan checks that the list is in round order, 8 cards
  a round, so that it can be split into decks without storing anything new.
- The plan checks how the race period index marks the start of a new war week, against F2's fixtures and stored snapshots,
  and what applies when a gap in snapshots hides it.
- The security headers now allow pictures only from the app itself. FR-005 needs exactly one more host, and the threat model
  needs an update for it.
- The display font and Inter need a licence the licence check accepts, and a "Why this dependency" section if they come as
  packages.
- The playbook, `docs/product/vision.md` and the F3 and F4 specs still describe the earlier screens. The plan adds a task to point
  them here.
- Blue #4C8DFF on a #16264A panel has a contrast of 4.65 to 1, just above the 4.5 that WCAG AA needs for normal text. Any
  lighter panel shade would fail, so the mockups' lighter tints are safer for small text. The plan checks every text colour
  against its background, including muted text on played tiles.
