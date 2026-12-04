# 0002: Game data from the official API through the RoyaleAPI proxy

Status: accepted
Date: 2026-12-04
Deciders: Ian McLean

## Context and problem

All game data comes from Supercell's official Clash Royale API (free, developer account). Keys only work from IP
addresses listed on the key. Cloudflare Workers have no fixed outbound IP.

## Options considered

| Option | Verdict |
| --- | --- |
| RoyaleAPI proxy (`https://proxy.royaleapi.dev/v1`, key created for IP 45.79.218.79) | Chosen: free, widely used, drop-in |
| A fixed-IP host (VPS or a provider with static egress) for API calls only | Costs money; fallback |
| Scraping third-party stats sites | Rejected: against their terms and fragile |

## Decision

All calls go through one API-client module with: base URL from config, the key from a Wrangler secret,
tag normalisation (uppercase, letter O to zero, `#` encoded), Zod validation of every response, under 5 requests/second,
exponential backoff on 429, and caching for at least the polling interval.

The battle log returns only the last 25 battles, so polling cadence is a correctness requirement, not a performance one.

## Spike results (paste `uv run spike/cr_spike.py report` output here)

```
Elixir Edge spike - 04 Dec 2026 17:07 UTC - player #2YG92PQC2, clan #9VRJ028J

Player profile                     OK    DaveClash, 14000 trophies
Current deck in profile            OK    Firecracker, Musketeer, Witch, Bats, Hog Rider, Arrows, Skeletons, Knight
Path of Legends in profile         OK    {"leagueNumber": 1, "trophies": 0, "rank": null}
Battle log                         OK    40 battles
  battle types seen                INFO  boatBattle, pathOfLegend, riverRaceDuel, riverRaceDuelColosseum, riverRacePvP, trail
  oldest / newest                  INFO  20261113T145300.000Z / 20261204T093732.819Z
  opponent card levels             OK    present
Upcoming chests (optional)         OK    16 items
Clan profile                       OK    Opsters™️, 48 members, score 138419, war trophies 4658
  clan location                    INFO  United Kingdom (id 57000248)
Clan members                       OK    48 members
Current river race                 OK    state=full, period=colosseum, 5 clans
River race log                     OK    5 recent races
Locations                          OK    262 locations
  United Kingdom location id       OK    57000248
  International/global id          INFO  57000006
Clan rankings (UK)                 OK    999 clans listed
  your clan's UK rank              INFO  #119
Clan war rankings (UK)             OK    999 clans listed
  your clan's UK war rank          INFO  #14
Path of Legends players (UK)       OK    200 players
Clan rankings (global)             OK    1000 clans listed
  your clan's global rank          INFO  not in list (lowest listed score 139874)
Clan war rankings (global)         OK    1000 clans listed
  your clan's global war rank      INFO  #643
Path of Legends players (global)   OK    200 players
Card list                          OK    123 cards, 4 support items
Official CR blog page              OK    HTTP 200, 6 article links
RoyaleAPI blog RSS (guess)         OK    HTTP 200, is a feed
RoyaleAPI blog feed (guess)        FAIL  HTTP 403

1 FAIL line(s). Copy this report into ADR-0002. Raw JSON is in spike-output/ (git-ignored).
```

| Question | Answer from the spike |
| --- | --- |
| Do all required endpoints work through the proxy? |Yes|
| United Kingdom location id |57000248|
| Clan's UK / global rank, or gap to the list |UK #119; Global #643|
| Path of Legends rankings endpoint works? |Yes|
| Upcoming chests endpoint works? (optional) |Yes|
| News: does the official blog page list article links? Any RSS feed? |Blog: HTTP 200, 6 article links|
| Battles per day you typically play (oldest-to-newest span of 25) |20261113T145300.000Z / 20261204T093732.819Z|

If you play more than 25 battles in 15 minutes, nothing is lost; if the span of 25 battles is under 1 hour, tighten polling for your tag.

## Consequences

Good: £0; official, structured data.

Bad: a third party (the proxy) sees the API key, which only grants read access to public game data; no SLA from
either Supercell or the proxy; no published rate limit.

Controls: rotate the key in the developer portal if exposed; one client module so a fallback host is a one-line change.

Revisit if: the proxy is down for more than a day, Supercell changes key rules, or rate limiting bites.
