type Send = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Runs a sync job, then pings Healthchecks.io: the URL on success, URL/fail on failure (rethrowing
 * the job's error). With signals "success" a failure sends nothing, so the check alerts only when
 * successes stop. No URL (previews, local runs): no ping. A failed ping never changes the result.
 */
export async function withHealthcheck<T>(
  url: string | undefined,
  job: () => Promise<T>,
  send: Send = (u, init) => fetch(u, init),
  signals: "success" | "success_and_failure" = "success_and_failure",
): Promise<T> {
  let result: T;
  try {
    result = await job();
  } catch (err) {
    if (url && signals === "success_and_failure")
      await ping(`${url.replace(/\/+$/, "")}/fail`, send);
    throw err;
  }
  if (url) await ping(url, send);
  return result;
}

async function ping(url: string, send: Send): Promise<void> {
  try {
    const res = await send(url, { method: "GET", signal: AbortSignal.timeout(5000) });
    if (!res.ok)
      console.warn(JSON.stringify({ event: "healthcheck.ping_failed", status: res.status }));
  } catch {
    // The URL is a secret: log only that the ping failed.
    console.warn(JSON.stringify({ event: "healthcheck.ping_failed" }));
  }
}
