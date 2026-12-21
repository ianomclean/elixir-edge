# Runbook: battle sync (F1)

Battle sync keeps every battle the owner plays and a profile snapshot every 30 minutes. Design:
[specs/001-battle-sync](../../specs/001-battle-sync/spec.md). Code: `apps/api/src/jobs.ts` (cron and queue),
`apps/api/src/ingest/battle-sync.ts` (one run).

## How it runs

1. The cron (`*/15 * * * *`) sends one `battle-sync` message to the `elixir-edge-jobs` queue. At minutes 0 and 30 (UTC)
   the message asks for the profile too.
2. The queue consumer runs the job: it fetches the battle log (and the profile), stores new battles once each, keeps the
   raw response for 30 days, quarantines a response that fails validation, runs replay, and records the run in the
   `sync_run` table. Retention (the 30-day and 90-day deletions) runs once a day from the race-log job since F2
   ([clan-sync runbook](clan-sync.md)).
3. It pings Healthchecks: the check URL on success, `<url>/fail` on failure. A failure is also reported to Sentry, with
   its cause only (kind, HTTP status, endpoint, issue count): never a response body, tag, URL or key.
4. The message is always acknowledged. The next tick, at most 15 minutes later, is the retry.

## Healthchecks configuration (owner, once)

The check URL is the `HC_BATTLE_SYNC_URL` Wrangler secret. In Healthchecks.io set the battle-sync check to:

| Setting | Value    | Why                                                                         |
| ------- | -------- | --------------------------------------------------------------------------- |
| Period  | 15 min   | One run per cron tick                                                       |
| Grace   | 105 min  | Period + grace = 2 hours: a missing success alerts within 2 hours (FR-012) |

A `/fail` ping marks the check down at once, so a failing run alerts immediately; a run that never happens (cron or
queue stopped, Worker not deployed) alerts 2 hours after the last success. Each run sends at most one ping.

Previews and local runs have no `HC_BATTLE_SYNC_URL`, so they send nothing.

## When an alert fires

1. Find the latest runs (read-only; this table holds no tags, names or bodies):

   ```bash
   pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT id, scheduled_time, started_at, outcome, battles_fetched, battles_new, profile_stored, error_cause FROM sync_run ORDER BY id DESC LIMIT 10"
   ```

2. Read `error_cause.kind`:

   | `kind`                  | Meaning                                                    | What to do                                                                                                        |
   | ----------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
   | `api_error`             | The game API answered with `status`, or not at all (no `status`: network error, no answer within the 10 s timeout, or a body over 1 MB, which is never read or kept) | 403: check `CR_API_KEY` and the proxy IP allowlist. 429: wait; the client already backed off, or the API asked for more than 60 s, which the client never waits. 5xx or no `status`: wait a tick |
   | `validation`            | A response no longer matches the schema (game update)      | See "A quarantined response" below                                                                                |
   | `quarantine_too_large`  | An invalid response over 1 MB: not kept. Not expected since U3: the client refuses such a body as `api_error` first | As for `validation`, but there is no body to export; record a new fixture from a fresh response instead           |
   | `storage`               | A D1 write failed                                          | Check D1 status and free-tier limits in the Cloudflare dashboard                                                  |
   | `retention`             | Clean-up failed (race-log-sync since F2; data was already stored) | As for `storage`                                                                                                  |
   | `missing_battle_id_key` | `BATTLE_ID_KEY` is not set; nothing was written            | Set it (below)                                                                                                    |
   | `missing_api_key`       | `CR_API_KEY` is not set                                    | `pnpm exec wrangler secret put CR_API_KEY`                                                                        |

3. No `sync_run` rows at all for the last 2 hours means the job didn't run: check the cron trigger, the queue consumer
   and the last deploy (`pnpm exec wrangler deployments list`).

4. If every fetched battle in a run was new, the run logged `battle_sync.possible_gap`: more than 25 battles may have
   been played between two runs, and older ones are lost.

## `BATTLE_ID_KEY`

The HMAC key for battle IDs ([contract](../../specs/001-battle-sync/contracts/battle-id.md)). Without the key, nobody can
work out which players a battle ID belongs to by guessing tags. It is a Wrangler secret and nothing else: never in code,
tests, logs, issues, CI or the preview seed (FR-019). Tests use the synthetic key in `apps/api/vitest.config.ts`.

Create it once, before the job is switched on, and keep a copy in the password manager:

```bash
openssl rand -hex 32
```

```bash
pnpm exec wrangler secret put BATTLE_ID_KEY
```

There is no scheduled rotation. Changing the key changes every new battle ID, so a battle stored under the old key would
be stored again under the new one.

### If the key is lost or leaked (FR-019; the recovery job is not built in F1)

1. Create a new key as above and store it with `wrangler secret put BATTLE_ID_KEY`.
2. Ask for an issue to build the one-off recovery job: it recomputes, with the new key, the battle IDs of battles that
   still hold other players' tags (stored in the last 90 days), keeping the `v1|` message format. Battles stored more than
   90 days ago have no other tags left and keep their old IDs; they can't appear in a 25-battle log again, so no
   duplicates are expected.
3. Until that job has run, a battle seen again from the last 90 days may be stored a second time under its new ID.
4. A leaked key lets its holder test guessed tags against battles stored under it; that residual risk is accepted (spec,
   Assumptions).

## A quarantined response

A response that fails validation is kept unparsed in `quarantined_response` for 30 days (at most 1 MB). It still holds
real player names and tags, so only the owner may read it, and only to make a test fixture. Agents, CI, the app and
Sentry never see it.

1. List quarantined responses (metadata only: no tag or body):

   ```bash
   pnpm --filter @elixir-edge/api quarantine:list
   ```

2. Export one, to a path **outside** the repository (the script refuses a path inside it):

   ```bash
   pnpm --filter @elixir-edge/api quarantine:export <id> --out ~/quarantine-<id>.json
   ```

3. Replace every player name with `Test Player NNN`, every clan name with `Test Clan NN` and every tag with a synthetic
   `#PQL…` tag. `apps/api/test/fixtures/fixtures.test.ts` fails on anything else. Only then copy it into
   `apps/api/test/fixtures/`, delete the export, and give it to an agent.
4. Fix the schema in a PR with a test that uses the new fixture. After deploy, each run retries the oldest pending
   quarantined response with the new schema and stores its battles (marked `replayed`), including battles that have
   left the game's 25-battle window.

### Limit of replay (research.md R6)

Replay only inserts: a battle that was stored with a wrongly parsed field is not corrected by replaying its raw response,
because the battle already exists. To correct stored rows, the fix PR must include a migration or a one-off job. Raw
responses (kept 30 days) are re-parsed after a fix PR bumps `PARSER_VERSION`, up to 2 per run, to add anything the old
parser missed.
