# Quickstart: validating the deck doctor (F4)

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

As [F3's](../003-today-screen/quickstart.md#2-local-run), then open `/deck-doctor`. The seed has one battle, so most panels say how
many more they need.

## 3. Production switch-on (owner)

1. Follow plan.md "Owner steps".
2. After 05:15 UTC, `/deck-doctor` names any stored card missing from `card-roles.ts`, and Sentry has a warning for each. To list
   the stored cards:

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT id, name, elixir_cost FROM card ORDER BY id"
```

3. Check how Evolution and Hero slots are marked (research R3): the decks should match those you played:

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT b.battle_time, group_concat(c.name || coalesce(' [' || json_extract(j.value, '$.slot') || ']', '')) AS deck FROM battle_player p JOIN battle b ON b.battle_id = p.battle_id, json_each(p.cards) j JOIN card c ON c.id = json_extract(j.value, '$.id') WHERE p.role = 'owner' GROUP BY p.rowid ORDER BY b.battle_time DESC LIMIT 5"
```

4. After 08:00 UTC, the sample is stored:

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT * FROM top_deck_sample WHERE batch = 0"
```

5. Induced failure (SC-008): pause the job and confirm the alert arrives within 48 hours of the last success.
