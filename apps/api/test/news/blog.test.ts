import { describe, expect, it, vi } from "vitest";
import { BLOG_URL, BlogError, officialLink, readBlog } from "../../src/news/blog";

/** Answers by URL and records what was asked for. */
function site(answer: (url: string) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push({ url, init });
    return Promise.resolve(answer(url));
  };
  return { fetcher, calls };
}
const redirect = (location: string, status = 302) =>
  new Response(null, { status, headers: { Location: location } });
const failure = async (promise: Promise<unknown>) => {
  const error: unknown = await promise.catch((err: unknown) => err);
  if (!(error instanceof BlogError)) throw new Error("expected a BlogError", { cause: error });
  return error;
};

describe("readBlog (FR-017, research.md R8)", () => {
  it("reads one fixed page over HTTPS, following no redirect by itself", async () => {
    const { fetcher, calls } = site(() => new Response("<html>é</html>"));
    expect(await readBlog({ fetch: fetcher })).toBe("<html>é</html>");
    expect(BLOG_URL).toBe("https://supercell.com/en/games/clashroyale/blog/");
    expect(calls.map((c) => c.url)).toEqual([BLOG_URL]);
    expect(calls[0]?.init).toMatchObject({ redirect: "manual" });
  });

  it("follows a redirect on the official site, relative or not", async () => {
    const { fetcher, calls } = site((url) => {
      if (url === BLOG_URL) return redirect("/en/news/", 308);
      if (url === "https://supercell.com/en/news/") {
        return redirect("https://www.supercell.com/en/news/");
      }
      return new Response("moved");
    });
    expect(await readBlog({ fetch: fetcher })).toBe("moved");
    expect(calls).toHaveLength(3);
  });

  it.each([
    "https://supercell.com.example.net/",
    "https://notsupercell.com/",
    "http://supercell.com/en/",
    "https://supercell.com:8443/",
    "https://user@supercell.com/",
    "//example.net/",
    "javascript:alert(1)",
  ])("never follows a redirect to %s", async (location) => {
    const { fetcher, calls } = site(() => redirect(location));
    expect((await failure(readBlog({ fetch: fetcher }))).status).toBe(302);
    expect(calls).toHaveLength(1);
  });

  it("gives up after 3 redirects", async () => {
    const { fetcher, calls } = site(() => redirect(BLOG_URL));
    await failure(readBlog({ fetch: fetcher }));
    expect(calls).toHaveLength(4);
  });

  it("fails with the status only for an error page", async () => {
    const { fetcher } = site(() => new Response("secret page", { status: 503 }));
    const error = await failure(readBlog({ fetch: fetcher }));
    expect(error.status).toBe(503);
    expect(`${error.message} ${JSON.stringify(error)}`).not.toContain("secret");
  });

  it("stops reading once the page passes the size limit, declared or not", async () => {
    const declared = site(
      () => new Response("x", { headers: { "Content-Length": String(3 * 1024 * 1024) } }),
    );
    await failure(readBlog({ fetch: declared.fetcher }));

    const cancel = vi.fn();
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(256 * 1024));
      },
      cancel,
    });
    await failure(readBlog({ fetch: site(() => new Response(endless)).fetcher }));
    expect(cancel).toHaveBeenCalled();
    expect(sent).toBeLessThan(12);
  });

  it("times out when the page never answers, or never ends", async () => {
    const silent = site(() => new Promise<Response>(() => undefined));
    await failure(readBlog({ fetch: silent.fetcher, timeoutMs: 20 }));
    const stalled = site(() => new Response(new ReadableStream()));
    await failure(readBlog({ fetch: stalled.fetcher, timeoutMs: 20 }));
  });

  it("fails without details when the site can't be reached", async () => {
    const down: typeof fetch = () => Promise.reject(new TypeError("dns detail"));
    const error = await failure(readBlog({ fetch: down }));
    expect(error.status).toBeUndefined();
    expect(error.message).not.toContain("dns");
  });
});

describe("officialLink (US5 AS4)", () => {
  it.each([
    ["https://supercell.com/en/post/", "https://supercell.com/en/post/"],
    ["https://www.supercell.com/post", "https://www.supercell.com/post"],
    ["/en/games/clashroyale/blog/x/", "https://supercell.com/en/games/clashroyale/blog/x/"],
    ["HTTPS://SUPERCELL.COM/post", "https://supercell.com/post"],
    ["https://supercell.com:443/post", "https://supercell.com/post"],
  ])("accepts %s", (href, expected) => {
    expect(officialLink(href)).toBe(expected);
  });

  it.each([
    "https://supercell.com.example.net/post",
    "https://notsupercell.com/post",
    "http://supercell.com/post",
    "https://blog.supercell.com/post",
    "https://supercell.com@example.net/post",
    "https://user:pass@supercell.com/post",
    "https://supercell.com:8443/post",
    "https://supercell.com./post",
    "//example.net/post",
    "\\\\example.net\\post",
    "javascript:alert(1)",
    "data:text/html,x",
    "https://",
  ])("refuses %s", (href) => {
    expect(officialLink(href)).toBeNull();
  });
});
