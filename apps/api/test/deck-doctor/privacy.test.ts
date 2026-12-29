import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  runTopDeckBatch,
  runTopDeckFinish,
  runTopDeckSample,
} from "../../src/ingest/top-deck-sample";
import globalText from "../fixtures/pathoflegend-global.json?raw";
import ukText from "../fixtures/pathoflegend-uk.json?raw";
import { mockAccessCerts } from "../support/access";
import { routeApi } from "../support/f2";
import { clearTodayTables } from "../support/f3";
import { getDoctor, getEvidence, storeDoctorBattles, times } from "../support/f4";
import { captureLogs, clearSyncTables } from "../support/sync";
import { clearTopDecks, logOf, queueEnv, SAMPLED_AT } from "../support/top-decks";

/** Any tag, and the names of players in the fixtures. */
const PERSONAL = /#[0289PYLQGRJCUV]{3,}|Test (?:Player|Clan)/;
/** The only tables a tag may be in: raw responses, deleted after 30 days (FR-020). */
const RAW = ["raw_response", "quarantined_response"];

beforeEach(async () => {
  await clearSyncTables();
  await clearTodayTables();
  await clearTopDecks();
});
afterEach(() => {
  vi.restoreAllMocks();
});

it("the whole top-deck job stores no player's tag, name or battle (FR-020, FR-026, SC-007)", async () => {
  const logs = captureLogs();
  const { api } = routeApi([
    [/57000248/, [ukText]],
    [/global/, [globalText]],
    ...["Q", "R", "J", "C", "U"].map((last): [RegExp, string[]] => [
      new RegExp(`#PQL0008${last}/`),
      [logOf(`#PQL0008${last}`)],
    ]),
  ]);
  const { env: jobEnv, sent } = queueEnv();
  await runTopDeckSample(jobEnv, { kind: "top-deck-sample", scheduledTime: SAMPLED_AT }, { api });
  for (const { message } of sent) {
    if (message.kind === "top-deck-batch") await runTopDeckBatch(jobEnv, message, { api });
    if (message.kind === "top-deck-finish") await runTopDeckFinish(jobEnv, message);
  }

  const { results: tables } = await env.DB.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'table'
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'`,
  ).all<{ name: string }>();
  const filled: string[] = [];
  for (const { name } of tables) {
    const { results } = await env.DB.prepare(`SELECT * FROM "${name}"`).all();
    if (results.length > 0) filled.push(name);
    if (!RAW.includes(name)) expect(JSON.stringify(results), name).not.toMatch(PERSONAL);
  }
  expect(filled.sort()).toEqual([
    "raw_response",
    "sync_run",
    "top_deck_pair",
    "top_deck_sample",
    "top_deck_win_condition",
  ]);
  expect(logs.text()).not.toMatch(PERSONAL);
});

it("no response holds a tag or a player's name (FR-026)", async () => {
  mockAccessCerts();
  await storeDoctorBattles([
    ...times(20, { result: "loss" }),
    { mode: "war", time: new Date().toISOString() },
    { teammate: true },
  ]);
  const bodies = [
    await getDoctor("/ladder"),
    await getDoctor("/war"),
    await getEvidence("battles"),
    await getEvidence("card:99000000"),
  ];
  expect(bodies[0]).toMatchObject({ deck: { used: 20 } });
  expect(bodies[1]).toMatchObject({ decks: [{ number: 1 }] });
  for (const body of bodies) expect(JSON.stringify(body)).not.toMatch(PERSONAL);
});
