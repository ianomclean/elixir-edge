import { ukDate } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import type { Loaded } from "./Panel";

/** The newest official headline, as text, linking to the post (FR-017). */
export function HeadlinePanel({ headline }: { headline: Loaded<Today["headline"]> }) {
  return (
    <a
      href={headline.link}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-11 flex-col justify-center gap-1 break-words"
    >
      <span className="text-base font-semibold underline">{headline.title}</span>
      <span>{`${ukDate(headline.publishedOn)} (opens in a new tab)`}</span>
    </a>
  );
}
