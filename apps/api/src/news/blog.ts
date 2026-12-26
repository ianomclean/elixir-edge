// Reads the official blog page (specs/003-today-screen FR-017, research.md R8). The page is
// untrusted: one fixed address, a time limit, a size limit, and redirects only within the official
// site. Called from the news job only, never from a user request path. The blog is not the game
// API, so it doesn't go through ingest/client.ts.

export const BLOG_URL = "https://supercell.com/en/games/clashroyale/blog/";
const HOSTS = ["supercell.com", "www.supercell.com"];
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

/** The page could not be read. Carries the HTTP status only, never a URL or any of the page. */
export class BlogError extends Error {
  constructor(readonly status?: number) {
    super(`The blog could not be read${status === undefined ? "" : ` (${String(status)})`}`);
    this.name = "BlogError";
  }
}

/**
 * The absolute form of a link on the blog when it leads to the official site over HTTPS, or null.
 * The host is compared whole, so neither a longer host nor a user name can pass for it.
 */
export function officialLink(href: string, base = BLOG_URL): string | null {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  const official =
    url.protocol === "https:" &&
    HOSTS.includes(url.hostname) &&
    url.port === "" &&
    url.username === "" &&
    url.password === "";
  return official ? url.href : null;
}

/** The body as text, refused and cancelled once it passes MAX_BYTES. */
async function readCapped(res: Response): Promise<string> {
  if (Number(res.headers.get("Content-Length")) > MAX_BYTES) {
    await res.body?.cancel();
    throw new BlogError(res.status);
  }
  if (!res.body) return "";
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new BlogError(res.status);
    }
    text += decoder.decode(value, { stream: true });
  }
}

export interface ReadBlogOptions {
  fetch?: typeof fetch;
  /** For the whole read, redirects and body included. */
  timeoutMs?: number;
}

/** The blog page's HTML. Throws a BlogError when it can't be read. */
export async function readBlog(options: ReadBlogOptions = {}): Promise<string> {
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));
  const controller = new AbortController();

  async function read(): Promise<string> {
    let url = BLOG_URL;
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      const res = await doFetch(url, {
        headers: { Accept: "text/html" },
        redirect: "manual",
        signal: controller.signal,
      });
      if (res.ok) return readCapped(res);
      await res.body?.cancel();
      const location = res.headers.get("Location");
      const next = res.status >= 300 && res.status < 400 && location;
      const target = next ? officialLink(next, url) : null;
      if (target === null) throw new BlogError(res.status);
      url = target;
    }
    throw new BlogError();
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  // The race also covers a fetch or body that ignores the signal.
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new BlogError());
      controller.abort();
    }, options.timeoutMs ?? TIMEOUT_MS);
  });
  const reading = read();
  // Once the timeout has won, the aborted read's own rejection is expected.
  reading.catch(() => undefined);
  try {
    return await Promise.race([reading, timedOut]);
  } catch (err) {
    throw err instanceof BlogError ? err : new BlogError();
  } finally {
    clearTimeout(timer);
  }
}
