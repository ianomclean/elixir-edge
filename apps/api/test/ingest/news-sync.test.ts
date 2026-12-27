import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runNewsSync } from "../../src/ingest/news-sync";
import { BLOG_URL } from "../../src/news/blog";
import { blogPage, nextPage, post } from "../support/blog";
import { clearTodayTables } from "../support/f3";
import { captureLogs, clearSyncTables, count, syncEnv, syncRuns } from "../support/sync";

const NOW = new Date("2026-12-10T15:15:02.000Z");
const message = { kind: "news-sync", scheduledTime: "2026-12-10T15:15:00.000Z" } as const;
const run = (respond: () => Response) =>
  runNewsSync(syncEnv({ CR_API_MODE: "live" }), message, {
    now: () => NOW,
    fetch: () => Promise.resolve(respond()),
  });
const page = (html: string) => () => new Response(html);
const headlines = async () => (await env.DB.prepare("SELECT * FROM headline").all()).results;
const link = (day: string) =>
  `https://supercell.com/en/games/clashroyale/blog/news/test-post-${day}/`;

let logs: ReturnType<typeof captureLogs>;
beforeEach(async () => {
  await clearSyncTables();
  await clearTodayTables();
  logs = captureLogs();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("runNewsSync (FR-017)", () => {
  it("US5 AS1: stores the newest post's title, date and link in place of the last one", async () => {
    await run(page(blogPage([post("2026-11-20"), post("2026-12-01")])));
    expect(await headlines()).toEqual([
      {
        id: 1,
        title: "Test post of 2026-12-01",
        published_on: "2026-12-01",
        link: link("2026-12-01"),
      },
    ]);
    const second = await run(page(blogPage([post("2026-12-09"), post("2026-12-01")])));
    expect(second).toMatchObject({ outcome: "success", posts: 2 });
    expect(await headlines()).toMatchObject([{ id: 1, published_on: "2026-12-09" }]);
  });

  it("keeps the stored headline when the newest post on the page is older", async () => {
    await run(page(blogPage([post("2026-12-09")])));
    const older = await run(page(blogPage([post("2026-12-08"), post("2026-12-01")])));
    // A headline was read, so the run still counts as a success (FR-019).
    expect(older).toMatchObject({ outcome: "success", posts: 2 });
    expect(await headlines()).toEqual([
      {
        id: 1,
        title: "Test post of 2026-12-09",
        published_on: "2026-12-09",
        link: link("2026-12-09"),
      },
    ]);
  });

  it("replaces the stored headline with one of the same date, such as a corrected title", async () => {
    await run(page(blogPage([post("2026-12-09")])));
    await run(page(blogPage([post("2026-12-09", { title: "Corrected title" })])));
    expect(await headlines()).toMatchObject([
      { title: "Corrected title", published_on: "2026-12-09" },
    ]);
  });

  it.each([
    ["not_blog_page", "a consent or challenge page", "<html>Before you continue</html>"],
    ["not_blog_page", "an empty page", ""],
    ["not_blog_page", "another page of the site", nextPage({ statusCode: 404 })],
    ["no_headline", "a post list with no posts", blogPage([])],
    ["no_headline", "posts that all fail the checks", blogPage([post("soon")])],
  ])("US5 AS2: records %s for %s, keeping the stored headline", async (kind, _name, html) => {
    await run(page(blogPage([post("2026-12-01")])));
    await expect(run(page(html))).rejects.toMatchObject({ detail: { kind } });
    expect(await headlines()).toMatchObject([{ published_on: "2026-12-01" }]);
    expect((await syncRuns()).map((r) => [r.outcome, r.error_cause])).toEqual([
      ["success", null],
      ["failed", JSON.stringify({ kind })],
    ]);
  });

  it("records a page that can't be read by its status only", async () => {
    await expect(run(() => new Response("secret page", { status: 503 }))).rejects.toMatchObject({
      detail: { kind: "news_error", status: 503 },
    });
    expect((await syncRuns())[0]?.error_cause).toBe('{"kind":"news_error","status":503}');
    expect(logs.text()).not.toContain("secret");
  });

  it("stores the page nowhere, and logs neither a title nor a link (FR-020)", async () => {
    await run(page(blogPage([post("2026-12-01")])));
    expect(await count("raw_response")).toBe(0);
    expect(await count("quarantined_response")).toBe(0);
    expect(logs.text()).not.toMatch(/Test post|supercell/);
    expect(logs.events()).toContainEqual(
      expect.objectContaining({ event: "news_sync.run", outcome: "success", posts: 1 }),
    );
  });

  it("reads a built-in sample instead of the site in the preview Worker", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await runNewsSync(syncEnv({ CR_API_MODE: "fixtures" }), message);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await headlines()).toMatchObject([{ link: BLOG_URL }]);
  });
});
