import { describe, expect, it } from "vitest";
import { readHeadlines } from "../../src/news/headlines";
import { SAMPLE_BLOG_PAGE } from "../../src/news/sample";
import livePage from "../fixtures/blog.html?raw";
import { blogPage, post } from "../support/blog";

const titles = (html: string) => readHeadlines(html).map((h) => h.title);

describe("readHeadlines (FR-017)", () => {
  it("US5 AS1: gives every post's title, date and link, newest first", () => {
    expect(readHeadlines(blogPage([post("2026-11-20"), post("2026-12-01")]))).toEqual([
      {
        title: "Test post of 2026-12-01",
        publishedOn: "2026-12-01",
        link: "https://supercell.com/en/games/clashroyale/blog/news/test-post-2026-12-01/",
      },
      expect.objectContaining({ publishedOn: "2026-11-20" }),
    ]);
  });

  it("orders posts of one day by their time", () => {
    const html = blogPage([
      post("2026-12-01", { title: "Early", publishDate: "2026-12-01T08:00:00.000Z" }),
      post("2026-12-01", { title: "Late", publishDate: "2026-12-01T09:00:00.000Z" }),
    ]);
    expect(titles(html)).toEqual(["Late", "Early"]);
  });

  it.each([
    ["no posts", blogPage([])],
    ["a new layout", "<html><body><h1>News</h1></body></html>"],
    ["an empty page", ""],
    ["broken data", '<script id="__NEXT_DATA__" type="application/json">{"props":</script>'],
    ["data of another shape", '<script id="__NEXT_DATA__" type="application/json">[1]</script>'],
  ])("US5 AS2: reads nothing from %s", (_name, html) => {
    expect(readHeadlines(html)).toEqual([]);
  });

  it("US5 AS3: keeps markup in a title as plain text", () => {
    expect(titles(blogPage([post("2026-12-01", { title: "<b>New</b> &amp; season" })]))).toEqual([
      "<b>New</b> &amp; season",
    ]);
  });

  it("tidies white space, and removes control and text-direction characters", () => {
    const title = "  A\u0000 new\n\tseason\u202E  ";
    expect(titles(blogPage([post("2026-12-01", { title })]))).toEqual(["A new season"]);
  });

  it.each([
    "https://supercell.com.example.net/post",
    "https://notsupercell.com/post",
    "http://supercell.com/post",
    "javascript:alert(1)",
    "",
    null,
    42,
  ])("US5 AS4: skips a post linking to %s, keeping an older good one", (linkUrl) => {
    const html = blogPage([post("2026-12-05", { linkUrl }), post("2026-12-01")]);
    expect(titles(html)).toEqual(["Test post of 2026-12-01"]);
  });

  it.each(["", "soon", null, 20261205, "2026-13-45", "2026-02-30T10:00:00.000Z"])(
    "skips a post dated %s",
    (publishDate) => {
      const html = blogPage([post("2026-12-05", { publishDate }), post("2026-12-01")]);
      expect(titles(html)).toEqual(["Test post of 2026-12-01"]);
    },
  );

  it("accepts a title of 200 characters and skips a longer or empty one", () => {
    const html = blogPage([
      post("2026-12-05", { title: "x".repeat(201) }),
      post("2026-12-04", { title: "   " }),
      post("2026-12-03", { title: "y".repeat(200) }),
    ]);
    expect(titles(html)).toEqual(["y".repeat(200)]);
  });

  it("reads every post of the official page, trimmed on 2026-12-26", () => {
    const headlines = readHeadlines(livePage);
    expect(headlines).toHaveLength(6);
    expect(headlines[0]).toEqual({
      title: "December Balance Changes",
      publishedOn: "2026-12-08",
      link: "https://supercell.com/en/games/clashroyale/blog/release-notes/december-2026-balance-changes",
    });
    // Its date is written with an offset: 14:00 +02:00.
    expect(headlines.at(-1)).toMatchObject({ title: "Crown Series!", publishedOn: "2026-11-25" });
  });

  it("dates a post by the day in the UK", () => {
    const html = blogPage([post("2026-07-01", { publishDate: "2026-07-01T23:30:00.000Z" })]);
    expect(readHeadlines(html)[0]?.publishedOn).toBe("2026-07-02");
  });

  it("reads the sample page used by the preview Worker", () => {
    expect(readHeadlines(SAMPLE_BLOG_PAGE)).toHaveLength(1);
  });
});
