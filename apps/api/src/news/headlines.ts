// Turns the blog page into headlines (specs/003-today-screen FR-017, research.md R8). Everything on
// the page is untrusted text: each post passes a strict schema or is skipped, and nothing here
// evaluates or renders markup.
import { z } from "zod";
import { ukDay } from "../today/uk-time";
import { officialLink } from "./blog";

export const MAX_TITLE_LENGTH = 200;

export interface Headline {
  /** Plain text: any markup in it is shown as typed. */
  title: string;
  /** The UK date, YYYY-MM-DD. */
  publishedOn: string;
  /** HTTPS, on the official site. */
  link: string;
}

/** Control characters, and the marks that change text direction, which could disguise a title. */
const UNSAFE = /[\u0000-\u0008\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

const PostSchema = z.object({
  title: z
    .string()
    .transform((title) => title.replace(UNSAFE, "").replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1).max(MAX_TITLE_LENGTH)),
  publishDate: z.union([z.iso.datetime({ offset: true }), z.iso.date()]),
  linkUrl: z
    .string()
    .min(1)
    .transform((href, ctx) => {
      const link = officialLink(href);
      if (link !== null) return link;
      ctx.addIssue({ code: "custom", message: "not an official link" });
      return z.NEVER;
    }),
});

const PageDataSchema = z.object({
  props: z.object({ pageProps: z.object({ articles: z.array(z.unknown()) }) }),
});

/** The page's embedded data: the blog is a Next.js page that carries its posts as JSON. */
const PAGE_DATA = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/;

/** The page's post list, or null when it carries none. */
function pagePosts(html: string): unknown[] | null {
  let json: unknown;
  try {
    json = JSON.parse(PAGE_DATA.exec(html)?.[1] ?? "");
  } catch {
    return null;
  }
  const parsed = PageDataSchema.safeParse(json);
  return parsed.success ? parsed.data.props.pageProps.articles : null;
}

/** Whether this is the blog at all: a consent or challenge page carries no post list. */
export function hasPostList(html: string): boolean {
  return pagePosts(html) !== null;
}

/** The page's valid posts, newest first. Empty when the layout has changed. */
export function readHeadlines(html: string): Headline[] {
  return (pagePosts(html) ?? [])
    .flatMap((post) => {
      const parsed = PostSchema.safeParse(post);
      return parsed.success ? [parsed.data] : [];
    })
    .map((post) => ({ ...post, time: Date.parse(post.publishDate) }))
    .sort((a, b) => b.time - a.time)
    .map(({ title, linkUrl, time }) => ({
      title,
      publishedOn: ukDay(new Date(time)),
      link: linkUrl,
    }));
}
