# Contract: the deck doctor routes

Behind Cloudflare Access (403 without a valid token), `GET` only, `Cache-Control: no-store`. The Zod schemas in
`apps/api/src/deck-doctor/contract.ts` are the source; `apps/api/openapi.json` is generated from them. Objects are strict, so a
field that isn't listed, such as a player's name or tag, can't be sent.

| Route                                             | Response                                                                                                             |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `GET /api/deck-doctor`                            | All decks: battles and dates, the deck list, cards you lose to, archetypes, level gap, time pattern                  |
| `GET /api/deck-doctor/decks/{deck}`               | One deck: the same first four for it alone, win rates by mode, coverage, elixir and suggestions. 404 if never played |
| `GET /api/deck-doctor/battles?claim=&deck=&page=` | The battles behind a claim, newest first, 25 a page, with their total. 400 for an unknown claim, deck or page        |

`{deck}` is the deck identity of data-model.md, for example `26000000-26000014e-…`.

A figure below its minimum sample is `{ "status": "too_few", "battles", "needed" }`: the rate itself is never sent.

## Claims

| Claim                                       | Battles                                                   | With `deck` |
| ------------------------------------------- | --------------------------------------------------------- | ----------- |
| `battles`                                   | Every counted battle: identity, coverage, elixir, overall | Yes         |
| `mode:ladder_pol`, `mode:war`, `mode:other` | That mode                                                 | Yes         |
| `card:{id}`                                 | The card is in the opponent's deck                        | Yes         |
| `archetype:{id}`, `archetype:none`          | The win condition is in the opponent's deck; none listed  | Yes         |
| `level:under`, `level:even`, `level:over`   | That side of the level gap                                | Yes         |
| `time`                                      | Every battle the owner played, of any type                | No          |
| `hour:{0-23}`                               | Played in that UK hour                                    | No          |
| `session:short`, `:medium`, `:long`         | In a session of 1 to 3, 4 to 6, 7 or more battles         | No          |
| `tilt`                                      | Straight after 3 or more losses in a row in a session     | No          |
