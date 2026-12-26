// What the news job reads in the preview Worker instead of the official site: a made-up page.
import { BLOG_URL } from "./blog";

const data = {
  props: {
    pageProps: {
      articles: [
        {
          title: "Test headline: season update",
          publishDate: "2026-12-01T10:00:00.000Z",
          linkUrl: BLOG_URL,
        },
      ],
    },
  },
};

export const SAMPLE_BLOG_PAGE = `<!DOCTYPE html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`;
