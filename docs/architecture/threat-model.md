# Threat model

Status: **adopted** (2026-12-20) by Ian. The Security reviewer agent reads this file
(`.github/workflows/agents.yml`).

> AI-drafted from the code on `main` at F1 battle sync (#63 to #69). Every mitigation names the file that implements it;
> a control that lives outside the repo (Cloudflare or GitHub settings) says so. Audit IDs (C1, H2, M4, …) refer to
> `docs/reviews/phase1-audit.md`.

Scope: the app as built so far, one Worker (`elixir-edge`) with the Access check, four API routes, the static web build,
the 15-minute cron, the queue consumer that runs the sync jobs, and its calls to the game API, the official blog,
Healthchecks and Sentry. The
delivery pipeline (GitHub, CI, agents) is in [its own section](#delivery-pipeline) near the end.

Update this file whenever a change adds an asset, an entry point, an external service, a secret or a workflow.

## Threats with no mitigation

Nothing in the repo prevents these. Ian decided each one on 2026-12-20: U1, U5 and U6 are accepted, for the reason
given. U2, U3 and U4 were fixed in a separate PR and are now under [Fixed since adoption](#fixed-since-adoption).

| # | STRIDE | Threat | Why nothing stops it | Impact | Decision (2026-12-20) |
| --- | --- | --- | --- | --- | --- |
| U1 | Tampering | **The proxy, or anyone in front of the game API, alters responses**: invented battles, wrong trophies or results, stored as fact | `ingest/schemas.ts` checks shape, not truth. The response is not signed and nothing compares it with another source | Wrong statistics (constitution VI); raw bodies kept 30 days show what was received but not whether it was true | **Accepted.** ADR-0002 chose to trust the RoyaleAPI proxy as the only route to the official API |
| U5 | Information disclosure | **Deleted data stays restorable.** D1 Time Travel can restore the database to any minute in the last **7 days** on Workers Free (this app's plan, ADR-0001; 30 days on Workers Paid). So other players' tags nulled at 90 days, and raw and quarantined bodies deleted at 30 days, stay restorable for up to 7 more days | Time Travel is always on, and Cloudflare documents no way to turn it off or shorten it ([Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), read 2026-12-20). The retention job (`ingest/retention.ts`) can't change it | In practice, tags are kept up to 97 days and raw bodies up to 37 days | **Accepted.** Only the owner's Cloudflare account can restore, and the extra 7 days can't be avoided on D1. Revisit if the plan changes to Workers Paid (30 days) |
| U6 | Repudiation | **No record of owner reads of personal data**: `quarantine-export.ts`, or `wrangler d1 execute` against production | The app logs nothing about them. Cloudflare's account audit log may record API-token use (not checked) | Hard to show later who exported a quarantined body | **Accepted.** Ian is the single admin, so every such read is his |

Partly mitigated threats with a known gap are in the main table below, with the gap named (M4 global rate limit, the
unthrottled tunnel).

### Fixed since adoption

These were in the table above when the model was adopted. Each now has a mitigation, named here and in its STRIDE row.

| # | STRIDE | Threat | Mitigation | Implemented in |
| --- | --- | --- | --- | --- |
| U2 | Denial of service | **A large `Retry-After` stalls the sync job** | A `Retry-After` (seconds or an HTTP date) of up to 60 s is waited; a longer one is never waited: the request fails with `GameApiRetryAfterTooLongError` (a 429 `GameApiError`), so the run fails as `api_error` with status 429 and the next tick retries | `apps/api/src/ingest/client.ts` (`MAX_RETRY_AFTER_MS`, `parseRetryAfter`, `GameApiRetryAfterTooLongError`); tests in `apps/api/test/ingest/client.test.ts` |
| U3 | Denial of service | **An oversized response** | The client reads the body in chunks and cancels it once it passes 1 MB (a `Content-Length` over 1 MB is refused before reading), failing with `GameApiResponseTooLargeError`, so the run fails as `api_error` before anything is stored. `keepRaw` refuses a `raw_response` body over 1 MB, the same cap as quarantine | `apps/api/src/ingest/client.ts` (`MAX_RESPONSE_BYTES`, `readCapped`), `apps/api/src/ingest/raw-store.ts` (`MAX_RAW_BYTES`, `RawResponseTooLargeError`); tests in `apps/api/test/ingest/client.test.ts`, `apps/api/test/ingest/raw-store.test.ts`, `apps/api/test/ingest/battle-sync.test.ts` |
| U4 | Tampering (CSRF) | **A cross-site page makes a signed-in user's browser POST to `/api/monitoring/tunnel`** | A shared middleware on all of `/api/*` refuses any request but `GET`, `HEAD` and `OPTIONS` whose `Sec-Fetch-Site` is not `same-origin` or `none` (so `same-site`, which covers other `*.workers.dev` Workers, is refused), or whose `Origin` is not the request's own. It runs after Access and before every route, whatever the Access cookie's SameSite setting, so future state-changing routes inherit it. Requests with neither header (service tokens, curl) pass: a browser always sends `Origin` on a cross-origin POST | `apps/api/src/same-origin.ts` (`rejectCrossSite`), `apps/api/src/index.ts` (middleware order); tests in `apps/api/test/same-origin.test.ts` |

## Assets

| Asset | Why it matters | Where it lives |
| --- | --- | --- |
| A1 Battle data | The owner's battles, trophies and profile history. Must be complete and honest (constitution V, VI) | D1 `elixir-edge`: `battle`, `battle_player`, `profile_snapshot`, `sync_run` (`apps/api/src/db/schema.ts`) |
| A2 Other players' tags | Opponents and 2v2 teammates are not users of the app: their tags are personal data (ADR-0003). Kept 90 days, then set to NULL | `battle_player.tag`; inside raw and quarantined bodies; in battle IDs only as HMAC input. Top players' tags (F4): in raw bodies, and in the day's queue messages |
| A3 `BATTLE_ID_KEY` | The HMAC key that makes battle IDs unlinkable to guessed tags. Leaked: anyone can test guesses against stored IDs. Lost: new IDs differ, so battles can be stored twice | Wrangler secret (production); Ian's password manager. Tests use a synthetic key (`apps/api/vitest.config.ts`) |
| A4 `CR_API_KEY` | Supercell's terms require it to be secret; leaked means revoke and re-create | Wrangler secret (production only); the RoyaleAPI proxy sees it on every call (ADR-0002) |
| A5 Healthchecks URLs: every `HC_*_URL`, one per job (F3 adds `HC_CLAN_RANKING_SYNC_URL`, `HC_CARD_LIST_SYNC_URL`, `HC_NEWS_SYNC_URL`; F4 adds `HC_TOP_DECK_SAMPLE_URL`) | The URL is the credential. Leaked: anyone can ping "success" and hide a broken sync, or ping `/fail` to raise false alarms | Wrangler secrets (production only) |
| A6 `SENTRY_DSN` | Leaked: anyone can send events to the project and use its quota. Sentry treats DSNs as semi-public, but this app never gives it to the browser | Wrangler secret (production only) |
| A7 Raw and quarantined responses | Exact API bodies, **with real player names and tags**, kept 30 days for replay. Quarantined ones also failed validation, so they may be malformed or hostile | `raw_response`, `quarantined_response` (gzip); an owner export file on Ian's machine |

## Entry points

```
Browser ──HTTPS──▶ [Cloudflare Access] ──JWT──▶ Worker fetch ──▶ /api/health, /api/today, /api/deck-doctor/*,
                   (E1, edge)                    (access.ts re-checks every request)   /api/monitoring/*, ASSETS
                                                          │ POST /api/monitoring/tunnel (E5)
                                                          ▼
                                                    Sentry (Worker's DSN)
Cloudflare cron (E2) ──▶ scheduled() ──send──▶ Queue elixir-edge-jobs (E3) ──▶ queue() ──▶ battle sync
                                                                                   │
                         D1 ◀── validated rows, raw bodies ◀───────────────────────┤
                         Healthchecks ◀── ping ◀──────────────────────────────────┤
                         RoyaleAPI proxy (E4) ──▶ Supercell API   ◀── CR_API_KEY ──┤
                         supercell.com blog (E6) ◀── GET, no credentials ─────────┘
```

| Entry point | Who can reach it | What crosses it | Handler |
| --- | --- | --- | --- |
| E1 Cloudflare Access, then the Worker's `fetch` | Anyone on the internet reaches Access; only allow-listed emails and service tokens get past it | Every HTTP request, static assets included (`run_worker_first`) | `apps/api/src/index.ts`, `apps/api/src/auth/access.ts` |
| E2 Cron `*/15 * * * *` | Cloudflare only; `scheduled()` has no HTTP route in production | The scheduled time | `apps/api/src/jobs.ts` (`scheduleJobs`) |
| E3 Queue `elixir-edge-jobs` | The Worker's `JOBS` producer binding; anyone with Cloudflare account access (dashboard or API) | A job message | `apps/api/src/jobs.ts` (`consumeJobs`) |
| E4 The game API via the RoyaleAPI proxy | Outbound from jobs only; the response is untrusted input from a third party | `CR_API_KEY` out; battle log and profile JSON in | `apps/api/src/ingest/client.ts` |
| E5 The Sentry tunnel `POST /api/monitoring/tunnel` | Any request that passed E1 and the cross-site check (`src/same-origin.ts`) | A browser-built Sentry envelope, up to 1 MB | `apps/api/src/monitoring/tunnel.ts` |
| E6 The official blog on `supercell.com` (F3) | Outbound from the news job only; the page is untrusted input | Nothing but the request out; one HTML page, up to 2 MB, in | `apps/api/src/news/blog.ts` |

## Threats (STRIDE) and mitigations

Paths are under `apps/api/` unless they start with `.github/`, `apps/web/` or `wrangler.jsonc`.

### E1 Cloudflare Access and the Worker

| # | STRIDE | Threat | Mitigation | Implemented in | Gap |
| --- | --- | --- | --- | --- | --- |
| T1 | Spoofing | Reach the app or an asset without signing in | Access at the edge; the Worker re-checks the JWT on every request, before any route or asset, and fails closed on missing or malformed config | `src/auth/access.ts`, `src/index.ts` (middleware order), `wrangler.jsonc` (`run_worker_first`); tests in `test/auth/access.test.ts` | Access policies are not in the repo (M2; assumptions 1 to 3) |
| T2 | Spoofing | Forge a JWT: `alg: none`, HS256 with the public key, a rogue JWKS, wrong issuer or AUD | `algorithms: ["RS256"]`; issuer pinned to a `*.cloudflareaccess.com` team; AUD must be 64 hex; keys only from the team's certs URL; the certs override works only when both the request and the override are on localhost; 16 KB token cap | `src/auth/access.ts` | — |
| T3 | Spoofing | Replay a stolen or expired token | `exp` and `iat` required, `nbf` checked, 30 s clock tolerance | `src/auth/access.ts` | Session length is an Access setting, not in the repo |
| T4 | Spoofing | Use the preview service token on production | Production checks its own AUD; previews have their own Access application and AUD; the preview deploy fails if the AUDs match | `src/auth/access.ts`, `wrangler.jsonc`, `.github/workflows/preview-deploy.yml` | Production's Access policy must not allow the preview token (assumption 1) |
| T5 | Information disclosure | Battle data or pages kept in a shared or browser cache | `Cache-Control: no-store` on `/api/*`, `private, no-cache` on the web build, also on 403s | `src/security-headers.ts` (`noStore`), `src/index.ts`, `src/auth/access.ts` | — |
| T6 | Tampering, information disclosure | XSS, clickjacking, referrer leaks in the web app | Strict CSP (`'self'` only, no inline code), `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP and CORP `same-origin`, HSTS. One exception (F4b): card pictures load from exactly `https://api-assets.clashroyale.com`; the job stores no other address, and the browser sends no referrer. The copy-deck link opens the game's own site with `noopener` and no referrer; it holds 8 card IDs only | `src/security-headers.ts`, `src/cards/pictures.ts`, `test/security-headers.test.ts` | The picture host sees the IP address of a viewer's browser, and which cards it loads |
| T7 | Information disclosure | A route exposes battle data, raw bodies or secrets | `GET /api/today` (F3) returns the owner's own figures, card names, the clan's rank and a headline: no tag, no player's name and no other clan's name, checked against a strict schema and by a privacy scan; the `GET /api/deck-doctor` routes (F4) return the owner's figures and both decks of their battles, with no name or tag, checked the same way; raw and quarantined tables may be read only by `raw-store.ts` and `replay.ts`, and no Hono route module may import them; `/api/monitoring/config` returns a boolean, never the DSN; unknown `/api/*` is a plain 404 | `src/today/contract.ts`, `src/today/load.ts`, `src/index.ts`, `src/monitoring/tunnel.ts`, `test/architecture/raw-access.test.ts`, `test/today/privacy.test.ts` | — |
| T8 | Elevation of privilege | A signed-in user does something only the owner should | There are no roles and no write or admin routes: every authenticated caller can only read health, the Today screen and the deck doctor and send error events. Everyone on the Access allow-list sees the owner's figures | `src/index.ts` | Revisit when the first write or owner-only route is added |
| T9 | Denial of service | Request floods use up the Workers free tier | Access rejects unauthenticated traffic at the edge, before the Worker runs | Access (outside the repo) | Signed-in users and the service tokens are not rate-limited |
| T10 | Information disclosure | Denied requests leak why, or log personal data | 403 body is always `{"error":"forbidden"}`; the log has the reason and path only, never the token or email | `src/auth/access.ts` | — |

### E2 Cron and E3 queue

| # | STRIDE | Threat | Mitigation | Implemented in | Gap |
| --- | --- | --- | --- | --- | --- |
| T11 | Spoofing, tampering | A forged or malformed queue message steers the job | Every message is checked against a strict Zod schema; an unknown one is acked and logged without its body. The only effect of a valid forged message is one extra sync run, or a wrong top-deck sample (F4) until the next day's | `src/jobs.ts` (`JobMessageSchema`) | Account-level access to the queue is a Cloudflare setting |
| T12 | Spoofing | Trigger the cron from outside | `scheduled()` has no HTTP route in production; the cron only enqueues | `src/index.ts`, `src/jobs.ts`, `wrangler.jsonc` (previews have no cron) | — |
| T13 | Repudiation | No record of what a run did or why it failed | One `sync_run` row per run with counts and an error cause, kept 90 days; Healthchecks success or `/fail` ping; Sentry report | `src/ingest/battle-sync.ts`, `src/ingest/retention.ts`, `src/monitoring/healthchecks.ts`, `src/jobs.ts` | — |
| T14 | Denial of service | Sync silently stops (job crashes, key missing, cron removed) | Healthchecks alerts on a missed or failed ping; a missing key fails the run loudly instead of falling back | `src/monitoring/healthchecks.ts`, `src/ingest/client.ts` (`MissingApiKeyError`), `src/battles/battle-id.ts` (`MissingBattleIdKeyError`) | Needs the Healthchecks schedule set up (outside the repo) |
| T15 | Denial of service | Jobs use more than half a free-tier daily limit | At most 2 API calls per run; one quarantine and 2 raw replays per run; budget test per run and per day | `src/ingest/replay.ts` (`RAW_REPLAYS_PER_RUN`), `test/ingest/budget.test.ts` | — |

### E4 The game API via the proxy

| # | STRIDE | Threat | Mitigation | Implemented in | Gap |
| --- | --- | --- | --- | --- | --- |
| T16 | Tampering | A malformed or hostile response corrupts stored data | Zod validation before anything is stored; failures are quarantined unparsed (≤ 1 MB, 30 days) and replayed only after re-validation | `src/ingest/client.ts` (`validateRaw`), `src/ingest/schemas.ts`, `src/ingest/raw-store.ts`, `src/ingest/replay.ts` | Shape only, not truth: **U1** |
| T17 | Tampering | A tag injects a path or query into the API URL | Tags normalised (uppercase, O to 0), checked against the tag alphabet and URL-encoded | `src/ingest/client.ts` (`normaliseTag`, `encodeTag`) | — |
| T18 | Tampering | The same battle stored twice (overlapping logs, retries, replay) | Keyed battle ID from battle time and sorted tags; `INSERT … ON CONFLICT DO NOTHING` | `src/battles/battle-id.ts`, `src/battles/store.ts` | A new `BATTLE_ID_KEY` re-stores recent battles until the recovery job exists (`docs/runbooks/battle-sync.md`) |
| T19 | Tampering | SQL injection from response fields | Every query binds parameters; the export script's only interpolated value is checked to be digits | `src/battles/store.ts`, `src/ingest/raw-store.ts`, `src/ingest/profile.ts`, `src/ingest/retention.ts`, `scripts/quarantine-export.ts` | — |
| T20 | Elevation of privilege | Prompt injection in player or clan names reaches an agent | Names are never stored outside raw bodies; fixtures and the preview seed are synthetic; raw bodies never reach a fixture, the seed, logs or Sentry; the export reminds the owner never to give a body to an agent | `src/battles/normalise.ts`, `src/db/schema.ts` (no name columns), `scripts/check-seed.ts`, `test/architecture/raw-access.test.ts`, `scripts/quarantine-export.ts` | — |
| T21 | Information disclosure | `CR_API_KEY` leaks through logs, errors or Sentry | The key is used only in the request header; errors carry status and path only; Sentry collects no headers and no breadcrumbs; tests assert the key is absent from logs and events | `src/ingest/client.ts`, `src/monitoring/sentry.ts`, `test/ingest/battle-sync-job.test.ts` | — |
| T22 | Information disclosure | The proxy sees `CR_API_KEY` | Accepted in ADR-0002: read-only key for public data; rotate if exposed | `docs/adr/0002-game-data-source.md` | Accepted |
| T23 | Information disclosure | Previews call the real API or need the key | Fixtures mode serves recorded, synthetic fixtures; live mode refuses to start without a key | `src/ingest/fixtures.ts`, `src/ingest/client.ts` (`gameApiFromEnv`), `wrangler.jsonc` (`env.preview`) | — |
| T24 | Denial of service | Exceeding 5 requests/second, ignoring 429s, or a response that stalls or swamps the job | 250 ms throttle per client; exponential backoff on 429, up to 3 retries; a `Retry-After` over 60 s fails the run instead of waiting (U2); 10 s timeout per request; bodies over 1 MB are not read and fail the run, and `raw_response` keeps nothing over 1 MB (U3) | `src/ingest/client.ts`, `src/ingest/raw-store.ts` | Per client, not global (M4) |

### E5 The Sentry tunnel

| # | STRIDE | Threat | Mitigation | Implemented in | Gap |
| --- | --- | --- | --- | --- | --- |
| T25 | Tampering | SSRF: the client picks where the tunnel sends | The target comes from the Worker's `SENTRY_DSN` only; the envelope's own DSN is overwritten | `src/monitoring/tunnel.ts` (`envelopeUrl`, `rewriteEnvelope`) | — |
| T26 | Information disclosure | Personal data reaches Sentry from the browser or the Worker | Only `event` items are forwarded; user, request, breadcrumbs, extra and server name are dropped; tags and embedded names are redacted; the SDK collects no headers, cookies, bodies, query params or stack variables; events go through the Worker, so Sentry never sees the user's IP | `src/monitoring/sentry.ts`, `src/monitoring/tunnel.ts`, `apps/web/src/lib/monitoring.ts` | The envelope header (minus the DSN) is passed through unscrubbed; today the browser SDK puts no personal data there |
| T27 | Spoofing, tampering | Fake events sent through the tunnel | Only callers who passed Access can reach it; a POST whose `Origin` or `Sec-Fetch-Site` shows another site is refused (U4) | `src/auth/access.ts`, `src/same-origin.ts`, `src/index.ts` | — |
| T28 | Denial of service | Floods use up the Sentry quota or Worker memory | 1 MB body cap; 404 when Sentry is off | `src/monitoring/tunnel.ts` | No rate limit; the body is read in full before the size check |
| T29 | Information disclosure | The DSN reaches the browser | The browser gets a placeholder DSN and a boolean from `/api/monitoring/config` | `apps/web/src/lib/monitoring.ts`, `src/monitoring/tunnel.ts` | — |

### E6 The official blog (F3)

| # | STRIDE | Threat | Mitigation | Implemented in | Gap |
| --- | --- | --- | --- | --- | --- |
| T37 | Tampering | SSRF: a redirect sends the job to another host | One fixed address; redirects are followed by hand, at most 3, only to HTTPS on `supercell.com` or `www.supercell.com`, host compared whole, no port or user name. No credentials are sent | `src/news/blog.ts` (`officialLink`, `readBlog`); `test/news/blog.test.ts` | — |
| T38 | Tampering | XSS or a disguised link through a post's title or address | Each post passes a strict schema or is skipped: a title of at most 200 characters with control and text-direction characters removed, a real date, and a link that passes the same host check. The link is checked again when read from the database. React shows the title as text; the link opens with no opener or referrer | `src/news/headlines.ts`, `src/today/contract.ts`, `apps/web/src/components/today/HeadlinePanel.tsx` | A misleading but well-formed official post would be shown |
| T39 | Denial of service | A slow or huge page stalls the job, or a new layout breaks it | 10 s for the whole read; cancelled past 2 MB; in a job of its own; the last headline stays and the owner is alerted after 3 days | `src/news/blog.ts`, `src/ingest/news-sync.ts` | — |
| T40 | Elevation of privilege | Prompt injection in a title reaches an agent | The page is never stored; the title is never logged or sent to Sentry; the preview reads a made-up page | `src/ingest/news-sync.ts`, `src/news/sample.ts` | — |

### Assets at rest

| # | STRIDE | Threat | Mitigation | Implemented in | Gap |
| --- | --- | --- | --- | --- | --- |
| T30 | Information disclosure | Other players' tags kept longer than ADR-0003 allows | Tags of non-owners set to NULL 90 days after the battle is stored, on every run; no name or clan columns | `src/ingest/retention.ts`, `src/db/schema.ts`, `test/ingest/retention.test.ts` | Time Travel keeps 7 more days: **U5** (accepted) |
| T31 | Information disclosure | Raw or quarantined bodies (real names and tags) leak | Deleted after 30 days; read only by `raw-store.ts` and `replay.ts`; never logged, returned by a route or attached to an `Error`; not in fixtures or the seed | `src/ingest/raw-store.ts`, `src/ingest/replay.ts`, `src/ingest/client.ts` (`FetchResult`), `test/architecture/raw-access.test.ts` | — |
| T32 | Information disclosure | An exported quarantined body is committed or shared | Owner-only script; refuses any `--out` inside the repo (symlinks resolved); file mode 0600, never overwritten; redaction reminder; Gitleaks in CI | `scripts/quarantine-export.ts`, `scripts/quarantine-export.test.ts`, `.github/workflows/ci.yml` | The file on Ian's machine is his to delete |
| T33 | Information disclosure | `BATTLE_ID_KEY` leaks | Imported once per run as a non-extractable `CryptoKey`; never logged, stored or put in an error; tests assert it is absent from logs and events | `src/battles/battle-id.ts`, `src/ingest/battle-sync.ts` (`SyncError` carries kind, status, endpoint, count only), `test/ingest/battle-sync-job.test.ts` | Residual risk of a leak is accepted (spec assumptions; runbook) |
| T34 | Denial of service | `BATTLE_ID_KEY` lost | Owner keeps a copy in the password manager; recovery steps written down | `docs/runbooks/battle-sync.md` | The recovery job is not built (FR-019) |
| T35 | Information disclosure, spoofing | Healthchecks URLs leak and are used to fake a healthy sync | The URL is never logged, even on failure; Sentry breadcrumbs (which would hold fetch URLs) are off | `src/monitoring/healthchecks.ts`, `src/monitoring/sentry.ts` | If leaked, only rotating the check helps |
| T36 | Information disclosure | Secrets committed to the repo | Secrets only via `wrangler secret put`; Gitleaks pre-commit and in CI | `wrangler.jsonc` (comment), `lefthook.yml`, `.gitleaks.toml`, `.github/workflows/ci.yml` | — |

## Delivery pipeline

Carried over from the 2026-12-10 draft; statuses were **not** re-checked for this revision. Phase 3's security check
re-checks them.

| # | STRIDE | Threat | Controls in place | Gaps (audit ID) |
| --- | --- | --- | --- | --- |
| P1 | Tampering | Push unreviewed code to `main` (whatever reaches `main` deploys) | Gates exist but are advisory | **C1**: no PR, checks or code-owner review required |
| P2 | Tampering | A malicious or impostor Action or dependency in CI | SHA pins; image digests; lockfile; `minimumReleaseAge`; `allowBuilds`; `--ignore-scripts` in deploy; OSV gate | M5: SHA pinning not enforced in settings; L2 |
| P3 | Elevation of privilege | PR code runs next to a secret | Split workflows; base-branch agent config; no-secret CI; preview environments accept only `main` (#24) | **H1** (#15); **H2** (`claude.yml`); **H3** residual: the preview Cloudflare token can reach production (same account) |
| P4 | Elevation of privilege | Prompt injection makes an agent push, approve or leak | Reviewer agents are read-only, with a tool allowlist and a verdict schema; verdicts are sanitised and checked for credentials | H2; C1; M5 and #16 let bot approvals count |
| P5 | Information disclosure | Secrets in logs or artifacts | Gitleaks; push protection; secrets in environments; no ZAP or Gitleaks uploads | L3: ZAP puts the token on the command line; L9: the hook skips when Gitleaks is missing |
| P6 | Repudiation | Can't tell who or what changed production | Deploy messages carry the commit SHA; Actions logs; Worker observability | No alerting; C1 allows direct pushes |
| P7 | Tampering | A PR's seed or migrations corrupt preview data | Seed guard (data only, synthetic tags); preview DB only | L5 (#19) |
| P8 | Compliance | Trademark in name or domain, or a missing disclaimer | `.github/scripts/fan-content.ts` in CI; e2e checks; footer in `apps/web/src/components/Footer.tsx` | — |

## Assumptions that need checking by hand

These live outside the repo. They are true only if someone checks them. Record the date and who checked.

1. Production's Access application covers `elixir-edge.<sub>.workers.dev`. Its policies allow Ian's email list and the
   **production** service token only.
2. A separate preview Access application covers `elixir-edge-preview.<sub>.workers.dev` and
   `*-elixir-edge-preview.<sub>.workers.dev`. It allows only the **preview** service token and Ian. Its AUD equals
   `env.preview.vars.ACCESS_AUD`.
3. Production's preview URLs are either disabled or covered by production's Access application.
4. The Cloudflare tokens in `production` and `preview` have the narrowest permissions Cloudflare allows (see
   `docs/architecture/README.md`). Both are account-wide for Workers and D1 (H3).
5. The Claude GitHub App is installed only on this repo, with the permissions it needs.
6. Ian's GitHub and Cloudflare accounts use hardware-key or app-based 2FA.
7. The GitHub environments `production`, `preview` and `preview-e2e` each allow deployments only from `main`.
   `preview` and `preview-e2e` were set on 2026-12-11 (#24).
8. The Healthchecks checks for battle sync exist, match the 15-minute schedule and alert Ian.
