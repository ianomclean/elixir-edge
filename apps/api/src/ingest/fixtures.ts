// Fixtures mode for the game API client (the preview Worker): answers every request from the
// recorded, synthetic fixtures in test/fixtures, so previews need no API key and never call the
// real API. Any tag gets the same fixture. Responses still pass through the client's Zod checks.
import battlelog from "../../test/fixtures/battlelog.json";
import cards from "../../test/fixtures/cards.json";
import clan from "../../test/fixtures/clan.json";
import clanRankings from "../../test/fixtures/clanrankings.json";
import currentRiverRace from "../../test/fixtures/currentriverrace.json";
import members from "../../test/fixtures/members.json";
import pathOfLegendPlayers from "../../test/fixtures/pathoflegend-players.json";
import player from "../../test/fixtures/player.json";
import riverRaceLog from "../../test/fixtures/riverracelog.json";

const ROUTES: [RegExp, unknown][] = [
  [/\/players\/[^/]+\/battlelog$/, battlelog],
  [/\/players\/[^/]+$/, player],
  [/\/clans\/[^/]+\/currentriverrace$/, currentRiverRace],
  [/\/clans\/[^/]+\/members$/, members],
  [/\/clans\/[^/]+\/riverracelog$/, riverRaceLog],
  [/\/clans\/[^/]+$/, clan],
  [/\/cards$/, cards],
  [/\/locations\/[^/]+\/rankings\/clans$/, clanRankings],
  [/\/locations\/[^/]+\/pathoflegend\/players$/, pathOfLegendPlayers],
];

/** A fetch that serves fixtures by path and answers 404 for anything else. */
export const fixtureFetch: typeof fetch = (input) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  const body = ROUTES.find(([pattern]) => pattern.test(url.pathname))?.[1];
  return Promise.resolve(
    body === undefined ? new Response("not a fixture", { status: 404 }) : Response.json(body),
  );
};
