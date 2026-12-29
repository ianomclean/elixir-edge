# Quickstart: validating the redesign (F4b)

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

Expected: all pass; line coverage of `src/ingest/**` and `src/deck-doctor/**` ≥ 80%; mutation score ≥ 70%.

## 2. Local run

As [F3's](../003-today-screen/quickstart.md#2-local-run), then open `/`, `/deck-doctor` and `/deck-doctor?tab=war`.

## 3. Production (owner)

1. After 05:15 UTC, the picture addresses are stored:

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT count(*) AS cards, count(picture) AS standard, count(picture_evolution) AS evolution, count(picture_hero) AS hero FROM card"
```

2. After 08:00 UTC, see how many pairs reach 20 battles (research R8):

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT count(*) AS pairs, sum(battles >= 20) AS shown, max(battles) AS most FROM top_deck_pair WHERE batch = 0"
```

3. Check the war week (research R4): `day` should be 0 on the first training day and 6 on the last war day:

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT period_index, period_index % 7 AS day, period_type, min(taken_at) AS first_seen FROM race_snapshot GROUP BY period_index, period_type ORDER BY first_seen DESC LIMIT 14"
```

4. Press a copy button on a phone with the game installed: it should open with the 8 cards shown (SC-004).
