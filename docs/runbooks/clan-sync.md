# Runbook: clan and river race sync (F2)

F2 keeps the clan's profile and members, the river race, the race history and clanmates' battles, and deletes a
player's data 90 days after they leave the clan. Design: [specs/002-clan-river-race-sync](../../specs/002-clan-river-race-sync/spec.md).
Code: `apps/api/src/jobs.ts` (schedule and queue), `apps/api/src/ingest/` (`clan-sync.ts`, `membership.ts`,
`river-race-sync.ts`, `race-log-sync.ts`, `member-battle-sync.ts`, `retention.ts`).

## How it runs

The 15-minute cron plans each tick (`planJobs`) and sends queue messages. The consumer runs each job, records it in
`sync_run`, pings that job's Healthchecks check (`/fail` on failure) and reports a failure to Sentry with its cause
only: kind, HTTP status, endpoint and issue count. Never a body, name, tag, URL or key.

| Job                  | When (UTC)                                                               | Health check (secret)                            |
| -------------------- | ------------------------------------------------------------------------ | ------------------------------------------------ |
| `clan-sync`          | Minutes 0 and 30                                                         | `clan-sync` (`HC_CLAN_SYNC_URL`)                 |
| `river-race-sync`    | Every 15 minutes on war days, at minute 0 otherwise                      | `river-race-sync` (`HC_RIVER_RACE_SYNC_URL`)     |
| `member-battle-sync` | Even hours at minute 15, one message per 10 members, 2 minutes apart      | `member-battle-sync` (`HC_MEMBER_BATTLE_SYNC_URL`) |
| `race-log-sync`      | 11:45 daily; also runs retention                                         | `race-log-sync` (`HC_RACE_LOG_SYNC_URL`)         |

A war day is decided from the latest stored race snapshot. No snapshot from the last 2 hours counts as a war day.
`training` and `none` (no race) do not count.

## Healthchecks configuration (owner, once)

| Check                | Period     | Grace      | Alerts after |
| -------------------- | ---------- | ---------- | ------------ |
| `clan-sync`          | 30 minutes | 30 minutes | 1 hour       |
| `river-race-sync`    | 1 hour     | 1 hour     | 2 hours      |
| `race-log-sync`      | 1 day      | 1 day      | 48 hours     |
| `member-battle-sync` | 2 hours    | 2 hours    | 4 hours      |

Create the three new checks, then `wrangler secret put` each URL. Previews and local runs have no URLs and send nothing.
Every member-battle job of a run pings the same check, so one failing job shows as down until the next success.

## Reading `sync_run`

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT kind, started_at, outcome, members_listed, members_joined, members_left, battles_fetched, battles_new, error_cause FROM sync_run WHERE kind != 'battle-sync' ORDER BY id DESC LIMIT 20"
```

`error_cause.kind` is one of `api_error`, `validation`, `quarantine_too_large`, `storage`, `retention`,
`missing_api_key`, `missing_battle_id_key`, `missing_clan_tag` or `implausible_member_list`.

## An implausible member list

A valid member list that is empty, or under half the current members, is refused. When that happens:

- no member snapshot, join, leave or name change is stored;
- the run fails with `implausible_member_list`;
- the log line `clan_sync.implausible_member_list` gives the counts.

It is usually a game-side glitch and clears on the next run. If the clan really lost more than half its members, every
run fails until the list is accepted. To accept it, set `left_at` for the players who left (by tag, outside the app) so
that the current count matches, and the next list is then accepted.

## Leaving, inactivity and the 90 days

- A member is recorded as having left (`clan_member.left_at`) by the first accepted list that does not hold them. A
  failed, invalid or refused list never marks anyone.
- A member still listed but unseen for more than 90 days counts as having left from the first fetch that shows it. No
  more snapshots are stored for them and their battle log is no longer fetched.
- A rejoin before deletion clears `left_at`. After deletion, a returning player starts as a new member and nothing
  comes back.
- The owner never leaves and none of the owner's data is deleted.
- Retention runs once a day, from `race-log-sync`. 90 days after `left_at` it deletes the member record (the only
  place a name is stored), their member snapshots and race participation. Their battles go too, unless the owner, a
  current member or a former member still within their 90 days also played. Those battles keep every field except the
  departed player's tag.
- Players who were never members keep F1's rule: their tag is removed from a battle 90 days after it is stored, and
  their race participation is deleted 90 days after the snapshot.

## Raw and quarantined responses

Raw and quarantined responses hold names and tags of clanmates, opponents and other clans' participants. They are kept
**only for replay and owner-made fixtures**, read **only by the replay job and the owner** (the
[quarantine export](battle-sync.md), with every name and tag replaced before a body becomes a fixture), and **deleted
30 days after they were fetched**. So the 90-day promise covers the stored records the app reads. Raw data about a
player never outlives it: a raw copy is gone 30 days after it was fetched.

## Capacity watch

Raw battle logs of clanmates are the largest stored item. Check the D1 database size in the Cloudflare dashboard
weekly. If it passes 300 MB, raise an issue: the fallback needs a spec change (shorter raw retention for clanmates'
logs) or a tier-3 change (an R2 bucket). If `wrangler tail` shows a `member-battle-sync` invocation over the free
10 ms CPU limit, lower `MEMBER_BATTLE_JOB_SIZE` in `apps/api/src/jobs.ts`.
