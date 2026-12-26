import { Hono } from "hono";
import type { Env } from "../env";
import { loadToday } from "./load";

/** GET /api/today: the Today screen's data. Always 200; each panel says whether it has data. */
export const todayRoutes = new Hono<{ Bindings: Env }>().get("/", async (c) =>
  c.json(await loadToday(c.env, new Date())),
);
