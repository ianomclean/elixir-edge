# Contract: F2 sync jobs

F2 adds no HTTP route. Its interfaces are the queue messages, each run's side effects, the health-check signals and the
structured logs. F1's [battle-sync contract](../../001-battle-sync/contracts/battle-sync-job.md) still holds for
`battle-sync`, except that it no longer runs retention (research R6).

## Queue messages (`JOBS`)

```ts
type JobMessage =
  | BattleSyncMessage // F1, unchanged
  | { kind: "clan-sync"; scheduledTime: string }
  | { kind: "river-race-sync"; scheduledTime: string }
  | { kind: "race-log-sync"; scheduledTime: string }
  | {
      kind: "member-battle-sync";
      scheduledTime: string;
      tags: string[]; /* 1–10 normalised tags */
    };
```

- Produced only by `scheduled()` through `planJobs` (research R1–R3); `scheduledTime` is the tick's UTC ISO time.
- Validated with strict Zod objects in the consumer. An unknown or malformed message is logged
  (`queue.unknown_message`, no body) and acked. Tags in a message are never logged.
- `member-battle-sync` chunk _i_ (from 0) is sent with `delaySeconds = 120 × i`.
- Every message is acked after its run, success or failure; the next scheduled run is the retry.

## Run lifecycle (every F2 job)

1. Prepare: the API client from `gameApiFromEnv(env)`; the normalised `CR_CLAN_TAG`; for `member-battle-sync` also
   `BATTLE_ID_KEY`. Missing → fail with `missing_api_key`, `missing_clan_tag` or `missing_battle_id_key`, nothing written.
2. Insert `sync_run` (`running`, `kind`).
3. Fetch(es), each independently: HTTP error → failed; invalid → quarantine (≤ 1 MB) and failed; valid and unchanged
   since the last kept raw response → nothing new (snapshots excepted, below); valid → store rows, then keep raw.
4. `race-log-sync` only: retention (research R6); a failure → cause `retention`.
5. Update `sync_run` with outcome and counts.
6. Signal through `withHealthcheck(<secret>, …)`: success → `GET <url>`; failure → `GET <url>/fail` and
   `Sentry.captureException(SyncError)`.

| Job                  | Calls                                  | Stores                                                                                      | Health check secret         |
| -------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------- |
| `clan-sync`          | `/clans/{tag}`, `/clans/{tag}/members` | Clan snapshot; if the list is accepted: member rows, snapshots, joins, leaves (research R4) | `HC_CLAN_SYNC_URL`          |
| `river-race-sync`    | `/clans/{tag}/currentriverrace`        | Race snapshot with its clans and the synced clan's participants                             | `HC_RIVER_RACE_SYNC_URL`    |
| `race-log-sync`      | `/clans/{tag}/riverracelog`            | Finished races not yet stored; then retention                                               | `HC_RACE_LOG_SYNC_URL`      |
| `member-battle-sync` | `/players/{tag}/battlelog` × ≤ 10      | New battles (research R5), one player's failure not stopping the rest                       | `HC_MEMBER_BATTLE_SYNC_URL` |

Snapshots (clan, member, race) are appended on every valid fetch, even when the body is unchanged, so the history has
one per interval (SC-001, SC-002); only the raw copy is skipped. A battle log or race log that is unchanged is not
re-parsed.

## Error causes (`sync_run.error_cause.kind`, `SyncError.detail.kind`)

F1's kinds (`api_error`, `validation`, `quarantine_too_large`, `storage`, `retention`, `missing_battle_id_key`,
`missing_api_key`) plus `implausible_member_list` and `missing_clan_tag`. Detail carries `{ kind, status?, endpoint?,
issueCount? }` only: never a body, URL, key, name or tag.

## Logs (one JSON line each)

| `event`                                                   | Fields                                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `clan_sync.run`                                           | `outcome`, `membersListed`, `membersJoined`, `membersLeft`, `durationMs`                               |
| `clan_sync.implausible_member_list` (warn)                | `listed`, `previous`                                                                                   |
| `clan_sync.owner_not_listed` (warn)                       | none                                                                                                   |
| `river_race_sync.run`                                     | `outcome`, `periodType`, `clans`, `participants`, `durationMs`                                         |
| `race_log_sync.run`                                       | `outcome`, `racesFetched`, `racesNew`, `durationMs`                                                    |
| `retention.run`                                           | `raw`, `quarantined`, `membersDeleted`, `battlesDeleted`, `tagsRemoved`, `participantsDeleted`, `runs` |
| `member_battle_sync.run`                                  | `outcome`, `players`, `playersFailed`, `battlesFetched`, `battlesNew`, `durationMs`                    |
| `member_battle_sync.possible_gap` (warn)                  | `battlesFetched` (no tag)                                                                              |
| `<job>.quarantined` / `<job>.quarantine_too_large` (warn) | `endpoint`, `sizeBytes`, `issueCount`                                                                  |
| `cron.jobs`                                               | `scheduledTime`, `kinds` (counts per kind)                                                             |

Never logged: response bodies, names, tags, the API key, `BATTLE_ID_KEY`, Healthchecks URLs.
