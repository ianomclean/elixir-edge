# Quickstart: validating battle sync (F1)

How to prove F1 works. Details live in [data-model.md](./data-model.md) and [contracts/](./contracts/).

## Prerequisites

- `pnpm i`; Node ≥ 22.
- No API key and no real `BATTLE_ID_KEY` are needed: tests use fixtures and the synthetic key from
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

| Spec scenario                                             | Test file                                                                    |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| US1 1–3, 10 (counts, overlap, re-seen after tag deletion) | `test/ingest/battle-sync.test.ts`, `test/battles/store.test.ts`              |
| US1 4, 7, 8, 11 (battle ID, fields, 2v2)                  | `test/battles/battle-id.test.ts`, `test/battles/normalise.test.ts`           |
| US1 5, 6 (quarantine, replay)                             | `test/ingest/raw-store.test.ts`, `test/ingest/replay.test.ts`                |
| US1 9, US4 2 (retention)                                  | `test/ingest/retention.test.ts`                                              |
| US1 12, FR-013 (no secrets)                               | `test/ingest/secrets.test.ts`                                                |
| US2 1, 2, 4 (signals)                                     | `test/ingest/battle-sync-job.test.ts` (Healthchecks and Sentry test doubles) |
| US3 1, 2 (snapshots)                                      | `test/ingest/profile.test.ts`                                                |
| US4 1, 3 (raw kept, replay idempotent)                    | `test/ingest/replay.test.ts`                                                 |
| US4 4, 6 (no reader outside replay)                       | `test/architecture/raw-access.test.ts`                                       |
| US4 5 (owner export)                                      | `apps/api/scripts/quarantine-export.test.ts`                                 |

## 2. Local end-to-end run (fixtures mode)

```bash
pnpm db:migrate:local
```

Create `.dev.vars` at the repository root (gitignored) with `CR_API_MODE=fixtures` and
`BATTLE_ID_KEY=local-only-key`, so the local Worker never calls the real API. Then start it with scheduled-event
testing on:

```bash
pnpm exec wrangler dev -c wrangler.jsonc --test-scheduled
```

Trigger the cron locally (wrangler's scheduled test endpoint):

```bash
curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"
```

Expected: logs show `battle_sync.run` with `outcome: "success"`; repeat the call and `battlesNew` is 0.

```bash
pnpm exec wrangler d1 execute elixir-edge --local --command "SELECT count(*) FROM battle; SELECT outcome, battles_fetched, battles_new FROM sync_run ORDER BY id DESC LIMIT 2;"
```

## 3. Production switch-on (owner)

1. `wrangler secret put BATTLE_ID_KEY` (32 random bytes, hex); copy to the password manager.
2. Healthchecks battle-sync check: period 15 min, grace 105 min.
3. Deploy (merge to `main`). Within 15 minutes Healthchecks shows a success ping and `sync_run` has a `success` row.
4. Induced-failure check (SC-003): temporarily remove `BATTLE_ID_KEY` on a staging copy or pause the cron; confirm a
   `/fail` ping and a Sentry issue without secrets, and an alert within 2 hours of the last success.
5. After 14 days compare stored battles with in-game history (SC-001).
6. `wrangler tail` during a run with new battles: confirm CPU time stays under the free 10 ms limit (research R7).
