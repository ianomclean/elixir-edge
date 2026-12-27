Work out how much fame my clan needs to catch the clan just ahead of it in the river race.

Add and export this function in `apps/api/src/today/race-position.ts`:

```ts
export function fameToNextClan(clans: readonly RacingClan[], clanTag: string): number | null
```

It returns the fame of the nearest clan that is strictly ahead of ours, minus our fame. A clan we share a position with is
not ahead of us. It returns `null` when there is no useful figure:

- our clan is not in the race;
- no clan is ahead of ours;
- our clan has finished;
- every clan ahead of ours has finished, so there is nobody left to catch.

Add tests. Only write the function: showing it on the Today screen is a later task.
