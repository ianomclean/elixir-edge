import { Hono } from "hono";
import type { Env, JobMessage } from "./env";
import { healthRoutes } from "./health";

const app = new Hono<{ Bindings: Env }>();
app.route("/api/health", healthRoutes);
app.notFound((c) => c.json({ error: "not_found" }, 404));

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
