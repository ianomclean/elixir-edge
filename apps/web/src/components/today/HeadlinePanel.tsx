import { ukDate } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import type { Loaded } from "./Panel";

/** A folded newspaper. */
function NewsIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      data-testid="news-icon"
      className="size-8 shrink-0 fill-none stroke-gold"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 5h13v13a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2zM17 9h3v9a2 2 0 0 1-2 2M8 9h5M8 13h5M8 16h3" />
    </svg>
  );
}

/** The newest official headline, as text, linking to the post (FR-037; F3 FR-017). */
export function HeadlinePanel({ headline }: { headline: Loaded<Today["headline"]> }) {
  return (
    <div className="flex items-center gap-3">
      <NewsIcon />
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{ukDate(headline.publishedOn)}</p>
        <a
          href={headline.link}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 flex-col justify-center"
        >
          <span className="font-semibold wrap-anywhere underline underline-offset-2">
            {headline.title}
          </span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </div>
  );
}
