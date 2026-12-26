# Quickstart: validating the Today screen (F3)

## 1. Automated checks

```bash
pnpm test
```

```bash
pnpm --filter @elixir-edge/api test:coverage
```

```bash
pnpm --filter @elixir-edge/api test:mutation
```

```bash
pnpm e2e --trace off
```

Expected: all pass; `src/ingest/**` and `src/deck-doctor/**` line coverage ≥ 80%; mutation score ≥ 70%.

## 2. Local run

```bash
pnpm db:migrate:local
```

```bash
pnpm dev
```

With an empty database every panel shows its empty state. To fill it, apply the synthetic seed:

```bash
pnpm exec wrangler d1 execute elixir-edge --local --file apps/api/seed/preview.sql
```

The seed uses the fixtures' tags, so also set `CR_PLAYER_TAG=#PQL00000` and `CR_CLAN_TAG=#PQL00002` in `.dev.vars`.

## 3. Production switch-on (owner)

1. Follow plan.md "Owner steps".
2. Within an hour of deploying, `sync_run` has a `clan-ranking-sync` row. By 05:15 UTC the card names are stored.
3. On a war day, see whether `fame` rises during the day (research R4) and the period index changes once a day (R3):

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT s.taken_at, s.period_type, s.period_index, group_concat(c.fame) AS fame FROM race_snapshot s JOIN race_clan c ON c.snapshot_id = s.id WHERE s.taken_at > datetime('now', '-2 days') GROUP BY s.id ORDER BY s.taken_at"
```

4. Induced failure (SC-008): pause one check's job and confirm the alert arrives inside its window.
