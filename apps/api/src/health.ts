import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import pkg from "../package.json";
import { health } from "./db/schema";
import type { Env } from "./env";

export interface HealthResponse {
  version: string;
  db: "ok" | "error";
}

export const healthRoutes = new Hono<{ Bindings: Env }>().get("/", async (c) => {
  let db: HealthResponse["db"] = "ok";
  try {
    await drizzle(c.env.DB).select({ id: health.id }).from(health).limit(1);
  } catch (err) {
    console.error(JSON.stringify({ event: "health.db_error", message: String(err) }));
    db = "error";
  }
  const body: HealthResponse = { version: pkg.version, db };
  return c.json(body, db === "ok" ? 200 : 503);
});
