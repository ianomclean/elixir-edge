# Quickstart: validating clan and river race sync (F2)

How to prove F2 works. Details: [data-model.md](./data-model.md), [contracts/sync-jobs.md](./contracts/sync-jobs.md).

## Prerequisites

- `pnpm i`; Node ≥ 22. No API key or real `BATTLE_ID_KEY`: tests use synthetic fixtures and the synthetic key in
  `apps/api/vitest.config.ts`.

## 1. Automated checks (agents and CI)

```bash
pnpm test
```

```bash
pnpm --filter @elixir-edge/api test:coverage
```

```bash
pnpm --filter @elixir-edge/api test:mutation
```

Expected: all pass; `src/ingest/**` line coverage ≥ 80%; mutation score on `src/battles/**` ≥ 70%.
The scenario-to-test map is in the PR description and in tasks.md.

## 2. Local run (fixtures mode)

```bash
pnpm db:migrate:local
```

With `.dev.vars` holding `CR_API_MODE=fixtures` and `BATTLE_ID_KEY=local-only-key`:

```bash
pnpm exec wrangler dev -c wrangler.jsonc --test-scheduled
```

Trigger a tick at minute 0 of an even hour, then minute 15 (the scheduled-test endpoint uses the current time, so
run it at those times or call `planJobs` from a test):

```bash
curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"
```

```bash
pnpm exec wrangler d1 execute elixir-edge --local --command "SELECT kind, outcome, members_listed, battles_new FROM sync_run ORDER BY id DESC LIMIT 6; SELECT count(*) FROM clan_member; SELECT period_type FROM race_snapshot ORDER BY id DESC LIMIT 1;"
```

## 3. Production switch-on (owner)

1. Create the Healthchecks checks and secrets in FR-016's table: `river-race-sync` (period 1 h, grace 1 h),
   `race-log-sync` (1 day, 1 day), `member-battle-sync` (2 h, 2 h); set the existing `clan-sync` to 30 min, 30 min.
   `wrangler secret put HC_RIVER_RACE_SYNC_URL`, `HC_RACE_LOG_SYNC_URL`, `HC_MEMBER_BATTLE_SYNC_URL`.
2. Deploy (merge to `main`). Within an hour every check has a success ping; `sync_run` has one row per kind.
3. `wrangler tail` during a `member-battle-sync` run: CPU time per invocation under the free 10 ms limit. If not, lower
   `MEMBER_BATTLE_JOB_SIZE` (research R3).
4. Induced failure (SC-005): pause one check's job (or point a staging copy at an invalid tag) and confirm the alert
   inside FR-016's window and a Sentry issue holding no tag, name or URL.
5. Weekly: database size in the Cloudflare dashboard under 300 MB (research R7).
