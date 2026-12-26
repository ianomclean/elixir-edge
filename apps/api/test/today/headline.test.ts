import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { clearTodayTables, storeRun, todayAt } from "../support/f3";
import { captureLogs } from "../support/sync";

const LINK = "https://supercell.com/en/games/clashroyale/blog/news/test-post/";
const store = (title: string, link = LINK) =>
  env.DB.prepare("INSERT INTO headline VALUES (1, ?, '2026-12-01', ?)").bind(title, link).run();
const headline = async (now = "2026-12-10T14:05:00.000Z") => (await todayAt(now)).headline;

beforeEach(clearTodayTables);

describe("the headline panel", () => {
  it("US5 AS1: gives the title, date and link, and no fetch time", async () => {
    await store("Test post");
    await storeRun("news-sync", "2026-12-10T09:15:02.000Z");
    expect(await headline()).toEqual({
      status: "ok",
      title: "Test post",
      publishedOn: "2026-12-01",
      link: LINK,
      stale: false,
    });
  });

  it("US5 AS3: passes markup in a title through as plain text", async () => {
    await store("<b>New</b> season");
    expect(await headline()).toMatchObject({ title: "<b>New</b> season" });
  });

  it("is out of date when no headline has been read for 3 days (FR-011)", async () => {
    await store("Test post");
    await storeRun("news-sync", "2026-12-10T09:15:02.000Z");
    await storeRun("news-sync", "2026-12-13T09:15:02.000Z", { outcome: "failed" });
    expect(await headline("2026-12-13T09:15:02.000Z")).toMatchObject({ stale: false });
    expect(await headline("2026-12-13T09:15:03.000Z")).toMatchObject({ stale: true });
  });

  it("has no data before the first headline", async () => {
    await storeRun("news-sync", "2026-12-10T09:15:02.000Z", { outcome: "failed" });
    expect(await headline()).toEqual({ status: "no_data" });
  });

  it("never sends a link to another site, even from the database", async () => {
    captureLogs();
    await store("Test post", "https://supercell.com.example.net/post");
    expect(await headline()).toEqual({ status: "error" });
  });
});
