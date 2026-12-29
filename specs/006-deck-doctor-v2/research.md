# Research: Deck doctor v2 and Today redesign (F4b)

Phase 0 of [plan.md](./plan.md). Resolves the spec's "Notes for the plan".

## R1. Routes

- **Decision**: `GET /api/deck-doctor/ladder` and `/war` replace `/api/deck-doctor` and `/api/deck-doctor/decks/{deck}`. Each answers
  one tab whole. `/battles` stays and gains an optional `mode`.
- **Rationale**: The old responses hold panels FR-012 takes off the screen and suggestions by rules this spec replaces. The web app
  is their only reader and ships in the same deploy.
- **Consequence**: `openapi.json` changes in a breaking way. CI asks for that to be announced with the `api-breaking` label.
- **Alternatives**: Keep the old routes unused (dead code with superseded advice); one route for both tabs (twice the work to show one).

## R2. A figure's battles (FR-006, FR-007)

- **Decision**: `mode=ladder_pol` or `mode=war` narrows any claim to one mode, and the claim `days:YYYY-MM-DD` is the 10 UK days
  ending that day. Filters over the same records make both the figure and its list.
- **Rationale**: F4's claims cover every mode a deck was played in; a Ladder deck's figures must not.

## R3. Duels hold their decks in round order (FR-021)

- **Checked**: In every recorded duel (24 cards, `riverRaceDuel` and `riverRaceDuelColosseum`), `cards` equals the cards of
  `rounds[]` joined in order, 8 a round. `toStoredCards` keeps that order as `position`.
- **Decision**: A duel's list is cut into eights. A list whose length isn't a multiple of 8 gives no deck. A test compares the
  fixtures' `cards` with their `rounds`, so a change in the API's order is noticed when fixtures are recorded again.

## R4. When a war week starts (FR-020)

- **Checked**: The recorded race has `periodIndex: 32`, `sectionIndex: 4`: one index a day, 7 to a week, 32 = 4 × 7 + 4. The training
  fixture has index 7, the first day of a week, and its closed war days are 3 and 4. So `periodIndex mod 7` is the day of the war week:
  0 to 2 training, 3 to 6 war. Production snapshots can't be read from here; the owner checks them (quickstart §3).
- **Decision**: The week starts `periodIndex mod 7` days before the current day does. The current day's start is F3's day end less 24
  hours. If that end has passed, whole weeks are added as needed.
- **Gaps in snapshots**: No earlier snapshot is needed, so a gap can't hide the start. With no index at all (no race, or nothing
  stored), the week starts on the latest Monday at F3's default change time, 10:00 UTC: finished races end on Monday mornings.
- **Limit**: F3's change time can be up to an hour early, so a battle in the last minutes of a week may count in the next one.

## R5. The four war decks (FR-020 to FR-024)

- **Decision**: Every deck use (time, round) of the week is listed; the newest is taken, then each next one sharing at most 4 cards
  with those taken, up to 4. Numbers follow each taken deck's own first use in the week.
- **Cost**: The owner's rows since the start of last week are already known from the battle records, so their cards are read by row
  number: a few hundred rows at most.

## R6. Choosing swaps (FR-014 to FR-016)

- **Decision**: For a role, every card that could come in is paired with the card that would go out for it (FR-016.2), then the
  pairs are ranked. A check's suggestions are that list in order. The same pair is never listed twice.
- **Joining**: A gap takes the card lost to most that the same role answers. A suggestion says which cards it answers: every one
  that its role answers and that is 10 points above. So "See the fix" finds it even when another card is named in the reason.
- **Building**: A missing building shows as a gap (FR-018), so the only building isn't taken out unless the card in is one too.
- **Unknown cards**: A card lost to that isn't on the role list, or a missing building in a deck with one, can't be judged: no swap.
- **Ground troop**: a card whose ID starts with 26 and that doesn't fly. The listed troops with other IDs are answered the same way by
  other rows, or by none.

## R7. The game's level scale (FR-011)

- **Decision**: Shown level = highest `maxLevel` among the owner's latest collection and the cards shown − (`maxLevel` − `level`).
- **Rationale**: The API gives levels counted within a rarity. A common card's maximum is the game's own scale, and every collection
  has one. Nothing new is stored.

## R8. The top-deck sample's new counts (FR-038) and cost

- **Counts**: A log holds up to 25 battles, so 150 players give up to 3,750 battles; how many are Path of Legends can't be known from
  here. A common win condition in 1 of 10 decks would have a few hundred, spread over the cards played with it: staple cards pass
  20, rare pairs don't. That is why FR-016 falls back to level.
- **Rows written**: A player's log has 1 to 3 decks, each about 9 pairs. That is about 200 pairs a batch of 10 players, and at most
  4,000 different ones a sample. With the index, and deletions, a day stays under 25,000 rows written, against 100,000 free. A
  test bounds the statements of a batch and of the finish.
- **Game API calls**: none added.

## R9. Fonts (FR-001)

- **Display font**: Luckiest Guy, from `@fontsource/luckiest-guy` (Apache-2.0, on the licence allowlist): chunky, with figures. Lilita
  One, the usual choice, is OFL-1.1.
- **Inter**: published only under OFL-1.1, which `.github/licences.json` doesn't allow. That file is tier 3. Copying the font files into
  the repository would pass the check without the owner having allowed the licence, so it isn't done. The change is proposed in an
  issue. Until it is allowed, `Inter` is first in the font list and the device's own sans-serif shows where Inter isn't installed.

## R10. Colours (FR-001, SC-007)

Contrast on background #0B1530, panel #16264A and inset #0F1C3C must be at least 4.5 for text. A test works these out from
`index.css`.

| Use                   | Colour         | On panel |
| --------------------- | -------------- | -------- |
| Text                  | #F4F7FF        | 13.9     |
| Muted text            | #B4C0DC        | 8.1      |
| Wins, as text         | #8DB5FF        | 7.1      |
| Losses, as text       | #FFA27D        | 7.5      |
| Gold, green           | as spec        | over 8   |
| White on a cost badge | #A81FAB behind | over 4.5 |

The badge's plain magenta #D33FD6 is too light behind small white text, so its figure is near-black #0B1530 instead.

## R11. Pictures and the copy link (FR-004, FR-005, FR-019)

- **Pictures**: `img-src` gains exactly `https://api-assets.clashroyale.com`. `Referrer-Policy: no-referrer` already applies to every
  page; the `img` says so too. Fixed width and height keep the page still while pictures load.
- **Copy link**: `<a target="_blank" rel="noopener noreferrer">`. No CSP directive restricts following a link, `noopener` and
  `Cross-Origin-Opener-Policy: same-origin` cut the opened page off, and there is no referrer. A unit test checks the attributes and
  a browser test opens the link under the real headers.

## R12. Behind a tap (FR-003)

- **Decision**: One `Reveal` part: a real button with `aria-expanded`, controlling the text after it. It works by keyboard, and closes
  the same way.
- **Alternatives**: Tooltips (not reachable by touch); a dialog (hides what it explains).
