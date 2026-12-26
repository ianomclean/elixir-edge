// The deck doctor's routes (specs/004-deck-doctor/contracts/deck-doctor-api.md): read-only, behind
// Access like every other, and over stored data only (FR-027).
import { Hono } from "hono";
import type { Env } from "../env";
import { DeckViewSchema, OverviewSchema } from "./contract";
import { loadBattles, loadCards } from "./load";
import { deckView, overview } from "./views";

export const deckDoctorRoutes = new Hono<{ Bindings: Env }>()
  .get("/", async (c) => {
    const [battles, cards] = await Promise.all([loadBattles(c.env), loadCards(c.env.DB)]);
    return c.json(OverviewSchema.parse(overview(battles, cards)));
  })
  .get("/decks/:deck", async (c) => {
    const [battles, cards] = await Promise.all([loadBattles(c.env), loadCards(c.env.DB)]);
    const view = deckView(battles, cards, c.req.param("deck"));
    return view ? c.json(DeckViewSchema.parse(view)) : c.json({ error: "not_found" }, 404);
  });
