# Contract: battle-sync job

F1 adds no HTTP route. Its interfaces are the queue message, the run's side effects, the health-check signals and the
structured logs.

## Queue message (`JOBS`, `elixir-edge-jobs`)

```ts
type JobMessage = {
  kind: "battle-sync";
  scheduledTime: string /* UTC ISO */;
  includeProfile: boolean;
};
```

- Produced only by `scheduled()` on cron `*/15 * * * *`; `includeProfile` = scheduled minute ∈ {0, 30}.
- Validated with Zod in the consumer; an unknown or malformed message is logged (`queue.unknown_message`, no body) and
  acked.
- The consumer always acks a `battle-sync` message after the run finishes (success or failure).

## Run lifecycle

1. Require `BATTLE_ID_KEY` (else fail: `missing_battle_id_key`, nothing written) and get the client from
   `gameApiFromEnv(env)`.
2. Insert `sync_run` (`running`).
3. Fetch battle log; if `includeProfile`, fetch profile. Each fetch independently: unchanged body → skip; valid → keep
   raw, store rows; invalid → quarantine (≤ 1 MB) and mark the run failed; HTTP error → mark failed.
4. Retention (data-model.md); replay (research R6). Since F2, retention runs once a day from the race-log job
   instead ([F2 research.md R6](../../002-clan-river-race-sync/research.md)).
5. Update `sync_run` (`success` only if every step succeeded).
6. Signal: success → `GET HC_BATTLE_SYNC_URL`; failure → `GET HC_BATTLE_SYNC_URL/fail` and
   `Sentry.captureException(SyncError)`. No URL configured → no signal. A failed ping never changes the outcome
   (existing `withHealthcheck`).

## Signals and error report

| Event                                                                              | Healthchecks     | Sentry                                                            |
| ---------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------- |
| Success                                                                            | `GET <url>`      | none                                                              |
| Any failure (HTTP status, 429 retries exhausted, validation, storage, missing key) | `GET <url>/fail` | `SyncError` with `{ kind, status?, endpoint?, issueCount? }` only |

`error_cause.kind` ∈ `api_error`, `validation`, `quarantine_too_large`, `storage`, `retention`,
`missing_battle_id_key`, `missing_api_key`.

## Logs (structured JSON, one line each)

| `event`                                   | Fields                                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------- |
| `battle_sync.run`                         | `outcome`, `battlesFetched`, `battlesNew`, `profileStored`, `durationMs`                  |
| `battle_sync.possible_gap` (warn)         | `battlesFetched`, `battlesNew` — when `battlesFetched > 0` and every one was new (FR-014) |
| `battle_sync.quarantined` (warn)          | `endpoint`, `sizeBytes`, `issueCount`                                                     |
| `battle_sync.quarantine_too_large` (warn) | `endpoint`, `sizeBytes`, `issueCount`                                                     |
| `battle_sync.replayed`                    | `source` (`quarantine` \| `raw`), `battlesNew`                                            |

Never logged: response bodies, names, the API key, `BATTLE_ID_KEY`, Healthchecks URLs.
