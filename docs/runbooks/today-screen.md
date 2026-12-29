# Runbook: the Today screen and its jobs (F3)

The Today screen shows the owner's war decks, river race position, day so far, last battles, nemesis card, the clan's
UK rank and the newest official headline. It only reads the database: `GET /api/today` never calls the game API or the
blog. Design: [specs/003-today-screen](../../specs/003-today-screen/spec.md), as
changed by [specs/006-deck-doctor-v2](../../specs/006-deck-doctor-v2/spec.md). Code: `apps/api/src/today/` (the
endpoint), `apps/api/src/ingest/` (`clan-ranking-sync.ts`, `card-list-sync.ts`, `news-sync.ts`), `apps/api/src/news/`
(reading the blog).

## The jobs F3 adds

They run and are recorded as [F2's jobs](clan-sync.md#how-it-runs) are.

| Job                 | When (UTC)                 | What it stores                                         | Health check (secret)                                  |
| ------------------- | -------------------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| `clan-ranking-sync` | Minute 45 of every hour    | The clan's UK rank and how many clans are listed        | `clan-ranking-sync` (`HC_CLAN_RANKING_SYNC_URL`)       |
| `card-list-sync`    | 05:15                      | Card names                                             | `card-list-sync` (`HC_CARD_LIST_SYNC_URL`)             |
| `news-sync`         | 03:15, 09:15, 15:15, 21:15 | The newest post's title, date and link: one row, replaced | `news-sync` (`HC_NEWS_SYNC_URL`), success only       |

Ranking records are deleted once 48 hours old, by the daily retention in `race-log-sync`.

## Healthchecks configuration (owner, once)

| Check               | Period  | Grace    | Alerts after |
| ------------------- | ------- | -------- | ------------ |
| `clan-ranking-sync` | 1 hour  | 1 hour   | 2 hours      |
| `card-list-sync`    | 1 day   | 1 day    | 48 hours     |
| `news-sync`         | 6 hours | 66 hours | 3 days       |

Create the three checks, then set each URL:

```bash
pnpm exec wrangler secret put HC_CLAN_RANKING_SYNC_URL
```

```bash
pnpm exec wrangler secret put HC_CARD_LIST_SYNC_URL
```

```bash
pnpm exec wrangler secret put HC_NEWS_SYNC_URL
```

Previews and local runs have no URLs and send nothing.

## When a panel shows no figures

| The panel says                            | Meaning                                                  | What to do                                                                |
| ----------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------- |
| "Out of date"                             | Its job hasn't succeeded within its window               | Read `sync_run` for that job (below)                                      |
| It can't be loaded                        | Reading or checking that panel's data failed             | Look for `today.panel_failed` in the Worker's logs; it names the panel only |
| The card's name isn't available           | The nemesis card isn't in the stored card list           | Wait for the next `card-list-sync`, or see why it fails                   |

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT kind, started_at, outcome, error_cause FROM sync_run WHERE kind IN ('clan-ranking-sync', 'card-list-sync', 'news-sync') ORDER BY id DESC LIMIT 20"
```

`error_cause.kind` is one of [F2's kinds](clan-sync.md#reading-sync_run) or, for `news-sync`:

- `news_error`: the blog could not be read. `status` is the HTTP status; without one, the site didn't answer in 10
  seconds or the page passed 2 MB. A 3xx status is a redirect away from the official site, which is never followed.
- `not_blog_page`: a page loaded, but without the blog's post list (`props.pageProps.articles` in its `__NEXT_DATA__`),
  most likely a consent or challenge page shown instead of the blog. Wait for the next run. If it keeps happening, open
  the blog in a browser: if it shows posts and its source has no such list, the site has moved the list, so fix
  `apps/api/src/news/headlines.ts`. If the list is there, the site is sending the job a different page.
- `no_headline`: the page has the post list, but it is empty or no post in it passed the checks, most likely because the
  posts' fields changed. Fix `apps/api/src/news/headlines.ts`.

After any of these, the last headline stays on the screen.

A stored headline is never replaced by one with an older date, so an out-of-date copy of the page can't bring back an old
post. Such a run still succeeds. It also means that if the official site removes its newest post, the headline stays until
a post of the same or a later date appears.

One failed `news-sync` sends no alert, on purpose; each failure is reported to Sentry.

## Checking the war figures against the game

The river race panel ranks by `fame`, as FR-006 says. Whether `fame` rises during an ordinary war day, or only when the
day closes, has not been confirmed: see [research R4](../../specs/003-today-screen/research.md) and the query in
[quickstart §3](../../specs/003-today-screen/quickstart.md).
