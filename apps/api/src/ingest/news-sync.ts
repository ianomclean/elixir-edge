// The news job (specs/003-today-screen FR-017, research.md R8): every 6 hours, reads the official
// blog and stores the newest post's title, date and link in place of the last one, unless the stored
// one is newer. The page itself is never stored. When nothing on it passes validation the stored
// headline stays and the run fails, saying whether the page was the blog at all.
import type { Env, NewsSyncMessage } from "../env";
import { BlogError, readBlog } from "../news/blog";
import { hasPostList, readHeadlines, type Headline } from "../news/headlines";
import { SAMPLE_BLOG_PAGE } from "../news/sample";
import { runSyncJob } from "./sync-run";

export interface NewsDeps {
  /** Default: the global fetch. */
  fetch?: typeof fetch;
  /** Default: the current time. */
  now?: () => Date;
}

/**
 * Replaces the stored headline, unless the new one is dated earlier: an out-of-date copy of the page
 * must not bring back an old post. One of the same date replaces it, so a corrected title gets in.
 */
async function storeHeadline(db: D1Database, headline: Headline): Promise<void> {
  await db
    .prepare(
      `INSERT INTO headline (id, title, published_on, link) VALUES (1, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET title = excluded.title, published_on = excluded.published_on,
         link = excluded.link
       WHERE excluded.published_on >= headline.published_on`,
    )
    .bind(headline.title, headline.publishedOn, headline.link)
    .run();
}

export interface NewsSummary extends Record<string, unknown> {
  /** Valid posts on the page. */
  posts: number | null;
}

export async function runNewsSync(
  env: Pick<Env, "DB" | "CR_API_MODE">,
  message: NewsSyncMessage,
  deps: NewsDeps = {},
) {
  const summary: NewsSummary = { posts: null };
  return runSyncJob(
    env.DB,
    {
      kind: "news-sync",
      scheduledTime: message.scheduledTime,
      now: deps.now ?? (() => new Date()),
      summary,
    },
    async (run) => {
      let page: string;
      try {
        // The preview Worker makes no outside calls, as for the game API.
        page =
          env.CR_API_MODE === "fixtures"
            ? SAMPLE_BLOG_PAGE
            : await readBlog(deps.fetch ? { fetch: deps.fetch } : {});
      } catch (err) {
        const status = err instanceof BlogError ? err.status : undefined;
        run.fail({ kind: "news_error", ...(status === undefined ? {} : { status }) });
        return;
      }
      const headlines = readHeadlines(page);
      summary.posts = headlines.length;
      const [newest] = headlines;
      if (!newest) {
        run.fail({ kind: hasPostList(page) ? "no_headline" : "not_blog_page" });
        return;
      }
      await storeHeadline(run.db, newest);
    },
  );
}
