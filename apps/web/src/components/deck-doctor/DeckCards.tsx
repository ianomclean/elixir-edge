import { CardPicture } from "@/components/CardPicture";
import type { LevelledCard } from "@/lib/deck-doctor";

interface Props {
  cards: LevelledCard[];
  /** The card a swap takes out: outlined and tagged, its picture as it is (FR-004). */
  out?: number | undefined;
}

/** A deck as 8 pictures, in two rows of four (FR-008). */
export function DeckCards({ cards, out }: Props) {
  return (
    <ul aria-label="The deck" className="grid grid-cols-4 gap-x-3 gap-y-4 pt-1.5 pl-1.5">
      {cards.map((card) => {
        const swapped = card.id === out;
        return (
          <li key={card.id} className="relative min-w-0">
            <CardPicture
              card={card}
              badge
              className={swapped ? "rounded-md outline-3 outline-offset-2 outline-loss" : undefined}
            />
            {swapped && (
              <span className="absolute -top-2 right-0 rounded-sm bg-loss px-1 text-xs font-bold text-ink">
                Swap
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
