# Contract: what changes in `GET /api/today` (F4b)

Everything else is as in [F3's contract](../../003-today-screen/contracts/today-api.md).

| Panel         | Change                                                                                                            |
| ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `race`        | `ok` and `not_moving` gain `bars`: each clan's `name`, `fame` and whether it is `own`, in race order. No clan tag |
| `lastBattles` | `results` becomes `battles`: `time`, `result`, crowns, `mode`, `trophyChange` (null when not stored), `opponent`  |
| `nemesis`     | `card` becomes an object with `id`, `name`, `elixirCost`, `picture`; gains `losses`                               |

`mode` is `ladder`, `path_of_legends`, `war` or `other`. `opponent` is `{ "status": "win_condition", "card" }`, `{ "status": "none" }`
(no listed win condition) or `{ "status": "not_shown" }` (not one 8-card deck a side).
