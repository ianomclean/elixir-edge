// A made-up blog page shaped like the official one, with synthetic posts only.
export interface SamplePost {
  title?: unknown;
  publishDate?: unknown;
  linkUrl?: unknown;
}

export const post = (day: string, more: SamplePost = {}) => ({
  title: `Test post of ${day}`,
  publishDate: `${day}T10:00:00.000Z`,
  linkUrl: `/en/games/clashroyale/blog/news/test-post-${day}/`,
  ...more,
});

/** A page of the official site carrying the given page data. */
export function nextPage(pageProps: unknown): string {
  const data = { props: { pageProps }, page: "/games/[game]/blog" };
  return `<!DOCTYPE html><html><head><title>Blog</title></head><body><div id="__next"></div>
<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`;
}

export const blogPage = (posts: SamplePost[]): string => nextPage({ articles: posts });
