# Contract: owner-only quarantine export (FR-018, US4 scenario 5)

Run by the project owner on their own machine with their own Wrangler login. Agents and CI never run it: they hold no
production D1 credentials for this purpose, and no app route exposes quarantine.

```bash
pnpm --filter @elixir-edge/api quarantine:list
pnpm --filter @elixir-edge/api quarantine:export <id> --out <path outside the repository>
```

- `list` prints `id`, `endpoint`, `fetched_at`, `size_bytes`, issue count and `status` only (no tag, no body).
- `export` runs `wrangler d1 execute elixir-edge --remote --json` for exactly one row, gunzips the body and writes one
  JSON file: `{ endpoint, tag, fetchedAt, issues, body }` where `body` is the exact response text, unparsed.
- Refuses (`exit 2`) when `--out` is missing or resolves inside the repository working tree, so the unredacted body
  cannot be committed by accident.
- Prints a reminder: replace every player name and tag before the body becomes a fixture (spec Assumptions).
