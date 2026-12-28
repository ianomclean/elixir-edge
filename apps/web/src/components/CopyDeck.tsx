const DECK_LINK = "https://link.clashroyale.com/deck/en?deck=";

interface Props {
  label: string;
  /** The deck's 8 card IDs, in the order of its latest battle. */
  cards: readonly number[];
}

/**
 * Opens the deck in the game (specs/006-deck-doctor-v2 FR-019). A plain link: the page it opens gets no
 * access to this one and no referrer, and the app itself changes nothing in the game.
 */
export function CopyDeck({ label, cards }: Props) {
  return (
    <div className="flex flex-col gap-1 text-center">
      <a
        href={`${DECK_LINK}${cards.join(";")}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-12 items-center justify-center rounded-xl bg-gold px-3 py-2 font-bold text-ink"
      >
        {label}
      </a>
      <span className="text-xs text-muted-foreground">
        You may need to set the Evolution or Hero slot again
      </span>
    </div>
  );
}
