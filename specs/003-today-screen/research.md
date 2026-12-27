# Research: Today screen (F3)

Phase 0 of [plan.md](./plan.md). F1's and F2's decisions still apply.

## R1. One endpoint with independent panels (FR-001, FR-011)

- **Decision**: `GET /api/today` returns every panel, each a union on `status`. Each panel's loader runs in parallel in
  its own `try`; a failure gives that panel `status: "error"` and is logged by panel name only.
- **Rationale**: One round trip keeps the phone fast (SC-001), and one bad panel can't hide the others.
- **Alternatives**: One route per panel (seven round trips); a pre-computed summary table (another thing to go stale;
  the reads are small enough, R10).

## R2. The UK day (FR-013)

- **Decision**: UK midnight is found with `Intl.DateTimeFormat` in `Europe/London`, in the Worker, from the Worker's
  clock. "The last record at or before midnight" counts only if taken at most 2 hours before it.
- **Rationale**: Correct on 23- and 25-hour days, needs no library, and ignores the device's clock and time zone.
- **Note**: If nothing has been fetched since midnight, the latest record is also the baseline, so the change is 0. That
  is FR-007 as written; the fetch time and out-of-date mark show it.

## R3. When the war day ends (FR-003 to FR-005)

- **Decision**: Read the clan's race snapshots of the last 7 days (at most 672). A change of day is two neighbouring
  snapshots, at most 1 hour apart, both with a period index, and the indexes differ. The change time is the earlier
  one's UTC time of day, cut to the minute. The current day was first seen at the first snapshot of the unbroken run
  that has the latest period index. The end is the first change time strictly after that.
- **The 1-hour limit is applied exactly.** Hourly training-day snapshots can be a few seconds over an hour apart, and
  that pair is then not used. War days are polled every 15 minutes, so the last 7 days hold other usable changes.
- **War day**: any period type but `training` and `none`, the same rule the scheduler uses (F2 R2).
- **Period index**: the recorded fixture has `periodIndex: 32`, `sectionIndex: 4` (32 = 4 × 7 + 4), which fits one index
  per day. Production snapshots can't be read from an agent session, so the owner checks this in quickstart §3.

## R4. Race position, and the open question about `fame` (FR-006)

- **Decision**: As FR-006 says: finished clans by finish time, then the rest by `fame`; equal values share a position.
- **Open question for the owner** (spec "Notes for the plan"): the evidence suggests that on an ordinary war day `fame`
  rises **only when the day closes**. In the recorded response, `periodLogs` keeps `pointsEarned` during a day apart from
  `progressStartOfDay` and `progressEndOfDay`, and each clan has a separate `periodPoints`. If so, the position shown
  is the one at the start of the day. F2 doesn't store `periodPoints`, so ranking by today's points needs a change to
  both specs. The fixture can't settle it: it is one colosseum response. Quickstart §3 has the query that does.

## R5. The owner's battles (FR-008, FR-009, FR-010)

- **Decision**: Battles are read in pages of 200 from `battle_player` rows with `role = 'owner'` and the owner's tag (the
  partial index `battle_player_role_tag_idx`), the last stored first, joined to `battle` with `CROSS JOIN`, which fixes
  SQLite's join order. Reading stops at the first page with nothing recent enough.
- **Rationale**: Clanmates' battles are about 1,500 a day. Scanning 30 days of them by time would read about 90,000 rows
  per screen load. Filtering all the owner's rows by time would read every battle ever played, so the cost would grow for
  ever. Battles are stored within minutes of being played, so stored order is close enough to time order for a page of
  200 to hide nothing.
- `sync_run` is read with `INDEXED BY`: SQLite otherwise scans the whole 90-day log to find the newest run of a kind.
- **Fetch time**: the start of the latest `battle-sync` run that read and stored a valid battle log
  (`battles_new IS NOT NULL`). `battle.stored_at` would look old whenever the owner hasn't played.

## R6. Nemesis (FR-010)

- **Decision**: `src/deck-doctor/loss-rates.ts`. A battle qualifies when it has exactly one player a side, each with 8
  cards, and its type is not a boat battle or a duel. Rates are compared by cross-multiplying whole numbers, so ties are
  exact. Percentages are rounded only for display.
- **Rationale**: A stored duel has 24 cards a side and a boat battle 12 on one side, so deck size excludes them even
  under a new type name.

## R7. Ranking and card list (FR-014 to FR-016, FR-018)

- **Decision**: `GET /locations/57000248/rankings/clans?limit=1000` and `GET /cards`, through the client. New raw
  endpoints `clanrankings` (tag: the configured clan's) and `cards` (tag `-`, as the column is required).
- An empty list fails validation: it would otherwise be stored as "not in the top 0".
- **Replay**: a ranking older than 48 hours is validated but not stored, as retention would delete it at once (SC-007).
  A replayed card list only adds missing cards, so an old name can't replace a newer one; the next daily fetch corrects
  a name.
- Only `items` is stored, not `supportItems` (tower troops): nothing uses them (FR-020).

## R8. News (FR-017)

- **Decision**: `src/news/blog.ts` reads one fixed URL on `supercell.com` with a 10 s timeout, a 2 MB cap and at most 3
  redirects, each followed only to HTTPS on `supercell.com` or `www.supercell.com`. `src/news/headlines.ts` turns the
  page into candidate posts and passes each through a strict schema (title, date, link host). The newest valid post
  replaces the stored one if its date is the same or later, so an out-of-date copy of the page can't bring back an old
  post. With no valid post, the run fails: with `not_blog_page` if the page has no post list (a consent or challenge
  page, or the list has moved), otherwise with `no_headline`.
- The page is a Next.js page that carries its posts as JSON in `__NEXT_DATA__`, at `props.pageProps.articles`, each with
  `title`, `publishDate` and a root-relative `linkUrl`. Checked against the live page on 2026-12-26; a copy trimmed to
  those fields is `apps/api/test/fixtures/blog.html`. The date shown is the UK date.
- The news job signals success only. Its check has no `/fail` ping, so a single failure doesn't alert (FR-019).
- The headline's freshness is the start of the last successful `news-sync` run; no extra field is stored (FR-020).

## R9. Schedule and migration

| Job                 | When (UTC)                    | Why then                                          |
| ------------------- | ----------------------------- | ------------------------------------------------- |
| `clan-ranking-sync` | Minute 45                     | 15 minutes before midnight UK time, all year      |
| `card-list-sync`    | 05:15                         | Odd hour: no member battle jobs in the same batch |
| `news-sync`         | 03:15, 09:15, 15:15 and 21:15 | As above                                          |

Migration 0003 rebuilds `raw_response` and `quarantined_response` to change a CHECK, copying every row, as 0002 did.
They are larger now. D1 runs the migration in a transaction, so a failure changes nothing and stops the deploy. The
owner checks the database size first.

## R10. Free-tier budget (SC-009)

| Limit (free)              | F3 adds per day                                                   | With F1 and F2 |
| ------------------------- | ----------------------------------------------------------------- | -------------- |
| Game API calls            | 24 + 1 = 25                                                       | < 1,000        |
| Queue operations (10,000) | (24 + 1 + 4) × 3 = 87                                             | ≈ 10%          |
| D1 rows written (100,000) | < 300                                                             | < 10%          |
| D1 rows read (5,000,000)  | Under 8,000 a screen load (a test guards it): 100 loads = 800,000 | < 40%          |
| Worker requests (100,000) | One a load                                                        | < 1%           |
| D1 storage (500 MB)       | 24 rankings a day at about 40 KB gzip = about 30 MB over 30 days  | F2's watch     |

## R11. Web (FR-011, FR-013, FR-022)

- **Decision**: `useToday` fetches on load, on `visibilitychange` to visible and on `pageshow` from the back-forward
  cache. A failed refresh replaces the figures with "can't load". Time left counts from the server's time plus the time
  elapsed on the page, so a wrong device clock doesn't matter; when it reaches 0 the panel changes to "waiting".
- Types come from the API's contract with a type-only import, so Zod is not shipped to the phone. The Worker validates
  the response against the strict schema before sending it.
