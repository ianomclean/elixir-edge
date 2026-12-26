// The deck doctor's routes (specs/004-deck-doctor/contracts/deck-doctor-api.md): read-only, behind
// Access like every other, and over stored data only (FR-027).
import { Hono } from "hono";
import type { Env } from "../env";
import { OverviewSchema } from "./contract";
import { loadBattles, loadCards } from "./load";
import { overview } from "./views";

export const deckDoctorRoutes = new Hono<{ Bindings: Env }>().get("/", async (c) => {
  const [battles, cards] = await Promise.all([loadBattles(c.env), loadCards(c.env.DB)]);
  return c.json(OverviewSchema.parse(overview(battles, cards)));
});
