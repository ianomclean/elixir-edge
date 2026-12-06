import { Hono } from "hono";
import { accessAuth, type AccessVariables } from "./auth/access";
import type { Env, JobMessage } from "./env";
import { healthRoutes } from "./health";
import { noStore, securityHeaders } from "./security-headers";

const app = new Hono<{ Bindings: Env; Variables: AccessVariables }>();

// Order matters: headers wrap everything (rejections included), then the Access check runs
// before any route, so a request without a valid token never reaches a handler or an asset.
app.use(securityHeaders);
app.use("/api/*", noStore);
app.use(accessAuth());

app.route("/api/health", healthRoutes);
app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

// Everything else is the web build. Copy the response so its headers can be changed; it sits
// behind Access, so shared caches must not keep it and browsers must revalidate.
app.all("*", async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "private, no-cache");
  return out;
});

export default {
  fetch: app.fetch,

  // Cron every 15 minutes. Only logs for now; polling jobs come later.
  scheduled(controller) {
    console.log(
      JSON.stringify({
        event: "cron.tick",
        cron: controller.cron,
        scheduledTime: new Date(controller.scheduledTime).toISOString(),
      }),
    );
  },

  // No job kinds exist yet: log and acknowledge every message.
  queue(batch) {
    for (const message of batch.messages) {
      console.log(JSON.stringify({ event: "queue.message", queue: batch.queue, id: message.id }));
      message.ack();
    }
  },
} satisfies ExportedHandler<Env, JobMessage>;
