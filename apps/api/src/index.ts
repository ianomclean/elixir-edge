import { withSentry } from "@sentry/cloudflare";
import { Hono } from "hono";
import { accessAuth, type AccessVariables } from "./auth/access";
import { deckDoctorRoutes } from "./deck-doctor/routes";
import type { Env, JobMessage } from "./env";
import { healthRoutes } from "./health";
import { consumeJobs, scheduleJobs } from "./jobs";
import { sentryOptions } from "./monitoring/sentry";
import { monitoringRoutes } from "./monitoring/tunnel";
import { rejectCrossSite } from "./same-origin";
import { noStore, securityHeaders } from "./security-headers";
import { todayRoutes } from "./today/routes";

const app = new Hono<{ Bindings: Env; Variables: AccessVariables }>();

// Order matters: headers wrap everything (rejections included), then the Access check runs
// before any route, so a request without a valid token never reaches a handler or an asset.
// Then every state-changing API request from another site is refused (U4), so routes added
// under /api/* get the check without opting in.
app.use(securityHeaders);
app.use("/api/*", noStore);
app.use(accessAuth());
app.use("/api/*", rejectCrossSite);

app.route("/api/health", healthRoutes);
app.route("/api/monitoring", monitoringRoutes());
app.route("/api/today", todayRoutes);
app.route("/api/deck-doctor", deckDoctorRoutes);
app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

// Everything else is the web build. Copy the response so its headers can be changed; it sits
// behind Access, so shared caches must not keep it and browsers must revalidate.
app.all("*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "private, no-cache");
  return out;
});

const handler = {
  fetch: app.fetch,

  // Cron every 15 minutes: enqueues one battle-sync job (src/jobs.ts).
  scheduled: (controller, env) => scheduleJobs(controller, env),

  // Runs each job, pings its health check, reports failures and acks every message.
  queue: (batch, env) => consumeJobs(batch, env),
} satisfies ExportedHandler<Env, JobMessage>;

// Reports uncaught errors from every handler to Sentry, when SENTRY_DSN is set.
export default withSentry((env: Env) => sentryOptions(env), handler);
