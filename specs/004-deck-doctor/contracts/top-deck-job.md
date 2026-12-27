# Contract: the top-deck sample job

Queue messages, validated with strict Zod objects. The run lifecycle is
[F2's](../../002-clan-river-race-sync/contracts/sync-jobs.md#run-lifecycle-every-f2-job).

| Message                                                         | When                      | Does                                                                  | Signals to `HC_TOP_DECK_SAMPLE_URL` |
| --------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------- | ----------------------------------- |
| `top-deck-sample` { `scheduledTime` }                           | 07:15 UTC                 | 2 ranking calls; deletes unfinished batches; sends the messages below | `/fail` on failure only             |
| `top-deck-batch` { `scheduledTime`, `batch`, `tags` (1 to 10) } | 2 minutes apart           | One battle log per tag; replaces that batch's rows                    | None                                |
| `top-deck-finish` { `scheduledTime`, `batches`, `players` }     | 10 minutes after the last | Adds the batches up; complete at 90% of `players` or more             | Success, or `/fail`                 |

`scheduledTime` identifies the sample. New error cause: `incomplete_sample`.

Logs: `top_deck_sample.run` { `players` }, `top_deck_batch.run` { `players`, `playersRead`, `decks` }, `top_deck_finish.run`
{ `players`, `playersRead` }, each with `outcome` and `durationMs`. Never a tag, name or body.
