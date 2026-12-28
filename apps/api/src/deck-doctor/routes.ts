// The deck doctor's routes (specs/004-deck-doctor/contracts/deck-doctor-api.md): read-only, behind
// Access like every other, and over stored data only (FR-027).
import { Hono } from "hono";
import type { Env } from "../env";
import { parseClaim, parseMode } from "./claims";
import {
  DeckViewSchema,
  EvidenceSchema,
  LadderSchema,
  OverviewSchema,
  WarSchema,
} from "./contract";
import { namedAfter } from "./deck-figures";
import { loadEvidence } from "./evidence";
import { ladderView, latestLadderBattle } from "./ladder-view";
import {
  loadBattleCards,
  loadBattles,
  loadCards,
  loadOwned,
  loadRaceSnapshots,
  loadSample,
  loadTopRates,
  loadWarBattles,
} from "./load";
import { deckView, overview } from "./views";
import { warView, weekDecks } from "./war-view";
import { warWeek, WEEK_MS } from "./war-week";

export const deckDoctorRoutes = new Hono<{ Bindings: Env }>()
  .get("/", async (c) => {
    const [battles, cards] = await Promise.all([loadBattles(c.env), loadCards(c.env.DB)]);
    return c.json(OverviewSchema.parse(overview(battles, cards)));
  })
  .get("/decks/:deck", async (c) => {
    const [battles, cards, sample, owned] = await Promise.all([
      loadBattles(c.env),
      loadCards(c.env.DB),
      loadSample(c.env.DB),
      loadOwned(c.env),
    ]);
    const data = { battles, cards, sample, owned, now: new Date() };
    const view = deckView(data, c.req.param("deck"));
    return view ? c.json(DeckViewSchema.parse(view)) : c.json({ error: "not_found" }, 404);
  })
  .get("/ladder", async (c) => {
    const [battles, cards, sample, owned] = await Promise.all([
      loadBattles(c.env),
      loadCards(c.env.DB),
      loadSample(c.env.DB),
      loadOwned(c.env),
    ]);
    const row = latestLadderBattle(battles.counted)?.row;
    const played =
      row === undefined ? [] : ((await loadBattleCards(c.env.DB, [row])).get(row) ?? []);
    const topRates = await loadTopRates(c.env.DB, sample, [namedAfter(played, cards)]);
    const data = { battles, cards, sample, owned, topRates, now: new Date() };
    return c.json(LadderSchema.parse(ladderView(data, played)));
  })
  .get("/war", async (c) => {
    const now = new Date();
    const week = warWeek(await loadRaceSnapshots(c.env, now), now);
    const lastWeek = new Date(Date.parse(week.start) - WEEK_MS).toISOString();
    const [played, battles, cards, sample, owned] = await Promise.all([
      loadWarBattles(c.env, lastWeek),
      loadBattles(c.env),
      loadCards(c.env.DB),
      loadSample(c.env.DB),
      loadOwned(c.env),
    ]);
    const found = weekDecks(played, week);
    const topRates = await loadTopRates(
      c.env.DB,
      sample,
      found.decks.map((d) => namedAfter(d.cards, cards)),
    );
    const data = { battles, cards, sample, owned, topRates, now };
    return c.json(WarSchema.parse(warView(data, found, week)));
  })
  .get("/battles", async (c) => {
    const { claim: name = "", deck = null, mode: modeName, page = "1" } = c.req.query();
    const mode = modeName === undefined ? null : parseMode(modeName);
    const claim = parseClaim(name, deck, mode);
    if (!claim || (mode === null && modeName !== undefined) || !/^[1-9]\d{0,5}$/.test(page)) {
      return c.json({ error: "bad_request" }, 400);
    }
    const [battles, cards, owned] = await Promise.all([
      loadBattles(c.env),
      loadCards(c.env.DB),
      loadOwned(c.env),
    ]);
    const request = { name, claim, deck, mode, page: Number(page) };
    const evidence = await loadEvidence(c.env.DB, battles, cards, owned, request);
    return c.json(EvidenceSchema.parse(evidence));
  });
