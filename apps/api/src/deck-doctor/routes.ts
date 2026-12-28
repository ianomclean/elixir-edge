// The deck doctor's routes (specs/004-deck-doctor/contracts/deck-doctor-api.md): read-only, behind
// Access like every other, and over stored data only (FR-027).
import { Hono } from "hono";
import type { Env } from "../env";
import { parseClaim, parseMode } from "./claims";
import { DeckViewSchema, EvidenceSchema, LadderSchema, OverviewSchema } from "./contract";
import { loadEvidence } from "./evidence";
import { ladderView, latestLadderBattle } from "./ladder-view";
import { loadBattleCards, loadBattles, loadCards, loadOwned, loadSample } from "./load";
import { deckView, overview } from "./views";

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
    const data = { battles, cards, sample, owned, now: new Date() };
    const row = latestLadderBattle(battles.counted)?.row;
    const played = row === undefined ? null : (await loadBattleCards(c.env.DB, [row])).get(row);
    return c.json(LadderSchema.parse(ladderView(data, played ?? [])));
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
