# Runbook: the deck doctor and its job (F4)

The deck doctor works out the owner's ladder deck and war decks, what beats them and the swaps to try from stored battles on
each request, and stores none of it. It never calls the game API. Design:
[specs/006-deck-doctor-v2](../../specs/006-deck-doctor-v2/spec.md), over the rules of
[specs/004-deck-doctor](../../specs/004-deck-doctor/spec.md). Code: `apps/api/src/deck-doctor/`, and the job in
`apps/api/src/ingest/top-deck-sample.ts`.

## The job F4 adds

Once a day it averages the elixir of top players' decks for each win condition, and counts the battles and wins of each card
in those decks (F4b). It is recorded as
[F2's jobs](clan-sync.md#how-it-runs) are, under three kinds in `sync_run`:

| Kind              | When (UTC)                     | What it does                                                     | Signal to `HC_TOP_DECK_SAMPLE_URL` |
| ----------------- | ------------------------------ | ---------------------------------------------------------------- | ---------------------------------- |
| `top-deck-sample` | 07:15                          | Reads both rankings, sends up to 15 batches                      | `/fail` only                       |
| `top-deck-batch`  | From 07:15, 2 minutes apart    | Reads up to 10 players' battle logs, stores counts               | None                               |
| `top-deck-finish` | 10 minutes after the last batch | Adds the batches up if 90% of players were read                 | Success, or `/fail`                |

`card-list-sync` (F3) now also stores each card's elixir cost, and the addresses of its pictures (F4b). A card with no stored
address shows by name until the next run.

## Healthchecks configuration (owner, once)

| Check             | Period | Grace | Alerts after |
| ----------------- | ------ | ----- | ------------ |
| `top-deck-sample` | 1 day  | 1 day | 48 hours     |

Create the check, then set its URL:

```bash
pnpm exec wrangler secret put HC_TOP_DECK_SAMPLE_URL
```

Previews and local runs have no URL and send nothing.

## When the sample is out of date or missing

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT kind, started_at, outcome, error_cause FROM sync_run WHERE kind LIKE 'top-deck-%' ORDER BY id DESC LIMIT 20"
```

`error_cause.kind` is one of [F2's kinds](clan-sync.md#reading-sync_run), or `incomplete_sample`: under 90% of the players' logs
were read, or no player was ranked. Read the `top-deck-batch` rows of the same day for the reason. The last complete sample
stays on the screen, marked out of date after 48 hours, and the next day's run is the retry.

## The card-role list

`apps/api/src/deck-doctor/card-roles.ts` says what each card does. The owner approves every change by PR. A card that isn't
on it is named behind a tap in the Deck check, and no gap is reported in a deck holding it. Each daily `card-list-sync` sends one Sentry warning per card, "Card not classified: … (date)", until it is on the list. After a new
card comes out:

1. Find its ID:

```bash
pnpm exec wrangler d1 execute elixir-edge --remote --command "SELECT id, name, elixir_cost FROM card ORDER BY id"
```

2. Add it to `apps/api/test/fixtures/production-cards.json`. A test now fails until the card is on the list.
3. Add it to the list with its roles, by the rules at the top of the file. Check the roles in the game first.

When a balance change alters a spell's elixir cost or damage, or the hitpoints of Skeletons, Bats, Musketeer or Wizard, check the spell
roles too. The rules are at the top of the file, and the figures are in `specs/004-deck-doctor/research.md` R5.

## Storage

Raw battle logs of top players are kept 30 days: about 55 to 80 MB. The [clan-sync runbook](clan-sync.md)'s advice on the
database's size covers them.
