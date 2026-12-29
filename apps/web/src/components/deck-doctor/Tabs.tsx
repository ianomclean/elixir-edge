import { DECK_DOCTOR_PATH, WAR_PATH } from "@/lib/deck-doctor";
import { cn } from "@/lib/utils";

/** The Deck doctor's two tabs (FR-008). Plain links, so each has its own address. */
export function Tabs({ current }: { current: "ladder" | "war" }) {
  const tab = (name: string, href: string, isCurrent: boolean) => (
    <a
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      className={cn(
        "flex min-h-11 flex-1 items-center justify-center rounded-lg text-sm font-bold",
        isCurrent ? "bg-gold text-ink" : "text-foreground",
      )}
    >
      {name}
    </a>
  );
  return (
    <nav aria-label="Deck doctor" className="flex gap-1 rounded-xl bg-card p-1">
      {tab("Ladder deck", DECK_DOCTOR_PATH, current === "ladder")}
      {tab("War decks", WAR_PATH, current === "war")}
    </nav>
  );
}
