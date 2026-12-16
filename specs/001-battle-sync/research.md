# Research: Battle sync (F1)

Phase 0 of [plan.md](./plan.md). The Technical Context had no open NEEDS CLARIFICATION items after reading the spec,
constitution, `docs/playbook.md`, `docs/architecture/README.md` and the existing code; the decisions below settle the
design questions the spec leaves to the plan.

## R1. Job shape: cron → queue → consumer

- **Decision**: The existing `scheduled` handler enqueues one `{ kind: "battle-sync", scheduledTime, includeProfile }`
  message per tick; `includeProfile` is true when the scheduled minute is 0 or 30 (UTC). The queue consumer runs the
  job. The consumer **acks** every message, failed or not: the failure is recorded in `sync_run`, pinged to `/fail` and
  reported to Sentry, and the next tick (≤ 15 min) is the retry.
- **Rationale**: Matches the playbook's "Cron → Queues → one consumer"; keeps outbound calls out of the cron path;
  acking avoids double `/fail` pings and DLQ noise, and a 15-minute retry is well inside the 25-battle window.
- **Alternatives**: Run the job inside `scheduled` (simpler, but departs from the agreed architecture and couples
  cron to I/O); `message.retry()` with `max_retries: 3` (re-pings, burns queue operations, and the retry may overlap
  the next tick).

## R2. Keyed battle ID

- **Decision**: `battle_id = hex(HMAC-SHA-256(key = BATTLE_ID_KEY as UTF-8 bytes, message))`, where
  `message = "v1|" + battleTimeIso + "|" + sortedTags.join(",")`. `battleTimeIso` is the API's
  `YYYYMMDDTHHMMSS.mmmZ` rewritten as `YYYY-MM-DDTHH:MM:SS.mmmZ`; tags pass through `normaliseTag` (uppercase,
  letter O → zero, leading `#`) and are sorted by code unit. Web Crypto `crypto.subtle.importKey` + `sign`. The key is
  imported once per run. See [contracts/battle-id.md](./contracts/battle-id.md).
- **Rationale**: FR-005/FR-016/FR-019; independent of which log or side the battle came from; the `v1|` prefix lets a
  future recovery job change the scheme without ambiguity.
- **Alternatives**: Plain SHA-256 (reversible by guessing tags, rejected in the spec); composite natural key
  (breaks after the 90-day tag deletion).

## R3. Validation and raw bodies in the client

- **Decision**: Add a variant to the client, `fetchBattleLog(tag)` / `fetchPlayer(tag)`, returning a discriminated
  result: `{ ok: true, data, raw, fetchedAt }` or `{ ok: false, issues, raw, fetchedAt }`. `raw` is the response text
  (read with `res.text()`, then `JSON.parse`). HTTP errors still throw `GameApiError` (status and path only). The raw
  body is **never** attached to an `Error`. Issues are reduced to `{ path, code }` before they leave the ingest layer.
- **Rationale**: Quarantine (FR-018) and raw retention (FR-009) need the exact bytes; keeping bodies out of `Error`
  objects keeps them out of Sentry (FR-009, FR-013) even if an error escapes.
- **Alternatives**: Put the body on `GameApiValidationError` (leak risk via Sentry serialisation); re-fetch on failure
  (wastes calls and may differ).

## R4. Raw-response storage size

- **Decision**: Store raw bodies gzip-compressed (`CompressionStream("gzip")`) as BLOBs in D1, with a SHA-256 of the
  uncompressed bytes. If the hash equals the latest kept raw response for the same endpoint and tag, the response is
  not stored again and is not re-parsed (no new data can come from identical bytes); the run still counts as a
  successful fetch.
- **Rationale**: A 25-battle log is ~660 KB uncompressed (the 6-battle fixture is 159 KB, mostly icon URLs) and
  ~12 KB per 6 battles gzipped (~50 KB per log). Worst case 96 logs + 48 profiles a day for 30 days ≈ 150 MB without
  de-duplication; with it, only polls that changed are kept. Comfortably below D1's 500 MB free database limit.
- **Alternatives**: R2 bucket (needs a new binding in tier-3 `wrangler.jsonc`); strip icon URLs (then it is no longer
  the raw response, defeating replay).

## R5. Quarantine

- **Decision**: Separate table `quarantined_response` (gzip body, endpoint, tag, fetched time, `{path, code}` issues,
  size, status). Bodies over 1 MB **uncompressed** are not kept; the run reports path, size and issue count only.
  Only `ingest/raw-store.ts` (write), `ingest/replay.ts` (read) and the owner's `scripts/quarantine-export.ts` may
  touch it; an architecture test enforces the first two inside `src/`.
- **Rationale**: FR-018, constitution IV. A separate table that no route queries satisfies "separate from every table
  the app reads" without a new binding.

## R6. Replay

- **Decision**: Two automatic paths, both run at the end of each battle-sync run and capped per run for CPU:
  1. **Quarantine retry**: the oldest `pending` quarantined response (1 per run) is validated against the current
     schema; if it passes, it goes through the same normalise/store path, is copied to `raw_response`, and is marked
     `replayed`. Still invalid: left pending until it expires at 30 days.
  2. **Raw re-parse**: each raw response records `parser_version`. When a fix PR bumps `PARSER_VERSION`, each run
     replays up to 2 raw responses with an older version, through the same idempotent store path, then stamps the
     new version.
- **Rationale**: FR-010 and US4 without any API route or manual trigger; idempotent inserts make replay safe.
  Battles that left the 25-battle window are recovered (US1 scenario 6).
- **Alternatives**: Queue message sent by the owner (no supported one-command way; and an admin route would expose
  raw data, violating US4 scenario 4).
- **Limit**: A parse bug that _wrongly stored_ fields is not corrected by insert-only replay; correcting stored rows
  needs a migration or one-off job in the fix PR. Recorded in the runbook.

## R7. CPU budget (Workers Free, 10 ms per invocation)

- **Decision**: Keep the run lean: hash first and skip parse/validate when the body is unchanged (most polls);
  import the HMAC key once; batch all inserts in one `DB.batch`; cap replay work per run. Measure with
  `wrangler tail` after deploy (quickstart step 6). If a full 25-new-battle run exceeds the limit, split the profile
  fetch into its own `profile-sync` message (same health check, pinged by the battle-log message only).
- **Rationale**: JSON parse + Zod on ~660 KB is the dominant cost; it only happens when the log changed.

## R8. Free-tier budget (SC-006)

| Limit (free)              | Per day at this cadence                                                                           | Share            |
| ------------------------- | ------------------------------------------------------------------------------------------------- | ---------------- |
| Game API calls (proxy)    | 96 battle-log + 48 profile = 144                                                                  | — (≈ 0.03 req/s) |
| Subrequests per run (50)  | ≤ 2 API + 1 Healthchecks + Sentry                                                                 | < 10%            |
| Queue operations (10,000) | 96 messages × 3 ops ≈ 288                                                                         | ≈ 3%             |
| D1 rows written (100,000) | ≈ 96 `sync_run` + ≤ 144 raw + 48 snapshots + battles (≈ 3–5 rows each × tens) + retention updates | < 2%             |
| D1 rows read (5,000,000)  | dedupe lookups, retention scans with indexes                                                      | < 1%             |
| D1 storage (500 MB)       | ≲ 100 MB raw at peak + small tables                                                               | < 25%            |

## R9. Mapping rules (validated battle → stored fields)

- **Owner side**: the side (`team` or `opponent`) containing the normalised `CR_PLAYER_TAG`; in F1 it is always
  `team`. Roles: owner; `teammate` (the other player on the owner's side, 2v2); `opponent`.
- **Mode class**: `pathOfLegend` → `ladder_pol`; `PvP` or `trail` whose `gameMode.name` starts with `Ladder` →
  `ladder_pol`; `type` starting with `riverRace`, `boatBattle` or `clanWar` → `war`; anything else → `other`. Type and
  game mode are also stored as given, so the class can be recomputed.
- **Result**: if `boatBattleWon` is a boolean, win/loss from it; otherwise compare the owner side's crowns with the
  other side's (higher win, lower loss, equal draw).
- **Cards**: per card `id`, `level`, `maxLevel` (needed to compare levels across rarities), `evolutionLevel` (null if
  absent), deck position 0–7, and `slot`: `evolution` when `evolutionLevel` = 1, `hero` when 2, else null. This reading
  of `evolutionLevel` is inferred from the spike fixtures; if wrong, raw replay (R6) re-derives it after a fix.
- **Player numbers**: `startingTrophies` and `trophyChange` where given, else null.
- **Never stored**: `name`, `clan`, `globalRank`, hit points, `iconUrls`, `supportCards`, `elixirLeaked`.

## R10. Retention and secrets

- **Decision**: Retention runs in every battle-sync run, after the fetches are stored (so a retention failure fails the run and is alerted): delete
  `raw_response` and `quarantined_response` with `fetched_at` < now − 30 days; set `battle_player.tag = NULL` for
  non-owner rows of battles with `stored_at` < now − 90 days; delete `sync_run` rows older than 90 days. All
  timestamps are UTC ISO-8601 text, so string comparison orders correctly.
- **Secrets**: `BATTLE_ID_KEY` is read from `env` once per run and passed only to `crypto.subtle.importKey`;
  `MissingBattleIdKeyError` fails the run before any write. Logs are structured JSON with counts only; Sentry gets a
  `SyncError` carrying `{ kind, status?, endpoint?, issueCount? }`. A test greps captured logs and error payloads for
  the synthetic key, the Healthchecks URL and the API key.
