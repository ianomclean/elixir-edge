# Contract: `GET /api/today`

Behind Cloudflare Access like every request (403 without a valid token). Read-only, `Cache-Control: no-store`. Always
`200` with every panel, even when some fail. The Zod schema in `apps/api/src/today/contract.ts` is the source;
`apps/api/openapi.json` is generated from it. All objects are strict, so an extra field (such as a tag) can't be sent.

`generatedAt` is the server's time. `fetchedAt` is UTC ISO-8601. `stale` is true when the data is older than its window
(2 hours; news 3 days). Every panel can also be `{ "status": "no_data" }` or `{ "status": "error" }`.

| Panel         | `status` values and fields                                                                                                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `war`         | `war_day` { `decksLeft` 0–4, `endsAt` }, `waiting`, `training`, `no_race`, `not_in_race`; each with `fetchedAt`, `stale`                                                                              |
| `race`        | `ok` { `position`, `joint`, `clans` }, `not_moving` { `clans` }, `no_race`; each with `fetchedAt`, `stale`                                                                                            |
| `trophies`    | `ok` { `trophies`, `change` (null when not available), `fetchedAt`, `stale` }                                                                                                                         |
| `record`      | `ok` { `wins`, `losses`, `draws`, `battles`, `fetchedAt`, `stale` }                                                                                                                                   |
| `lastBattles` | `ok` { `results`: up to 5 of `win` \| `loss` \| `draw`, newest first, `fetchedAt`, `stale` }                                                                                                          |
| `nemesis`     | `ok` { `card`, `lossPercent`, `battles`, `overallLossPercent`, `overallBattles` }, `name_unavailable`, `none` { `reason`: `too_few_battles` \| `none_above_overall` }; each with `fetchedAt`, `stale` |
| `ukRank`      | `ok` { `rank`, `clansListed`, `movement`: null or { `direction`: `up` \| `down` \| `same` \| `new`, `places` } }, `not_listed` { `clansListed` }; each with `fetchedAt`, `stale`                      |
| `headline`    | `ok` { `title`, `publishedOn`, `link`, `stale` }                                                                                                                                                      |

`trophies` and `record` are one panel on the screen; they come from different fetches, so each has its own time.

Never in the response: a player's name or tag, a clan's tag or name, an error message.
