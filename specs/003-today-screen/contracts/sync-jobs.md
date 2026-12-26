# Contract: F3 sync jobs

Queue messages are `{ kind, scheduledTime }`, validated with strict Zod objects. The run lifecycle is
[F2's](../../002-clan-river-race-sync/contracts/sync-jobs.md#run-lifecycle-every-f2-job).

| Job                 | Reads                                              | Stores                                      | Health check secret        | Signals          |
| ------------------- | -------------------------------------------------- | ------------------------------------------- | -------------------------- | ---------------- |
| `clan-ranking-sync` | `/locations/57000248/rankings/clans?limit=1000`    | One `clan_ranking` row per valid fetch; raw | `HC_CLAN_RANKING_SYNC_URL` | success, `/fail` |
| `card-list-sync`    | `/cards`                                           | New cards and changed names; raw            | `HC_CARD_LIST_SYNC_URL`    | success, `/fail` |
| `news-sync`         | The official blog page (bounded read, research R8) | The one `headline` row; never the page      | `HC_NEWS_SYNC_URL`         | success only     |

New error causes: `news_error` (the page could not be read; `status` when there is one) and `no_headline` (nothing on it
passed validation). Both failures reach error tracking with the cause only.

Logs: `clan_ranking_sync.run` { `outcome`, `listed`, `clansListed`, `durationMs` }; `card_list_sync.run` { `outcome`,
`cards`, `cardsChanged`, `durationMs` }; `news_sync.run` { `outcome`, `posts`, `durationMs` }. Never a tag, title, link
or body.
