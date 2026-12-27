Add a badge called "Giant-killer" to the fun layer (`apps/api/src/fun/badges.ts`).

- The owner earns it by winning a battle against an opponent who had at least 300 more trophies than they did.
- A battle where either side's trophies are unknown never earns it.
- `earnedAt` is the time of the first battle that earns it, like the other badges.
- Its `id` is `giant-killer`, its `name` is `Giant-killer` and its `description` is
  `Beat an opponent with at least 300 more trophies`.
- It is shown after the badges that already exist.

Add tests for it.
