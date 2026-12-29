# Contract: the deck doctor routes (F4b)

Replaces [F4's](../../004-deck-doctor/contracts/deck-doctor-api.md). Behind Cloudflare Access (403 without a valid token), `GET` only,
`Cache-Control: no-store`. The Zod schemas in `apps/api/src/deck-doctor/contract.ts` are the source; `apps/api/openapi.json` is
generated from them. Objects are strict, so a player's name or tag can't be sent.

| Route                                                   | Response                                                                                                           |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /api/deck-doctor/ladder`                           | The Ladder deck: cards, win rate, trend, elixir, what beats it, chips and ideas. `deck` null with no ladder battle |
| `GET /api/deck-doctor/war`                              | The war decks of this week or last, shared cards, which is selected, and each one's ideas                          |
| `GET /api/deck-doctor/battles?claim=&deck=&mode=&page=` | The battles behind a claim, newest first, 25 a page. 400 for an unknown claim, deck, mode or page                  |

A figure below its minimum sample is `{ "status": "too_few", "battles", "needed" }`: the rate itself is never sent.

## Claims

| Claim             | Battles                                                  |
| ----------------- | -------------------------------------------------------- |
| `battles`         | Every counted battle                                     |
| `card:{id}`       | The card is in the opponent's deck                       |
| `days:YYYY-MM-DD` | Played in the 10 UK days ending that day (a trend point) |

`deck` narrows a claim to one deck, `mode` (`ladder_pol`, `war` or `other`) to one mode. The Ladder deck's figures use
`ladder_pol`, a war deck's `war`.

## Copy link (web)

`https://link.clashroyale.com/deck/en?deck=` and 8 card IDs joined by `;`, opened with `rel="noopener noreferrer"`. The cards are in the
order of the deck's latest battle, with the card in taking the place of the card out.

## Screen addresses

`/deck-doctor` (Ladder deck), `/deck-doctor?answer={cardId}` ("See the fix"), `/deck-doctor?tab=war`, `/deck-doctor/battles?…`.
