import { cardName, type LevelledCard } from "@/lib/deck-doctor";
import { CardPicture } from "./CardPicture";
import { Reveal } from "./Reveal";

const cost = ({ elixirCost }: LevelledCard) =>
  elixirCost === null ? "elixir cost unknown" : `${String(elixirCost)} elixir`;

/** Each card's cost and level, for behind a tap. */
export function CostsAndLevels({ cards }: { cards: readonly LevelledCard[] }) {
  return (
    <ul>
      {cards.map((card, i) => (
        <li key={i}>{`${cardName(card)}: ${cost(card)}, level ${String(card.level)}`}</li>
      ))}
    </ul>
  );
}

/** A deck as one row of small pictures, their costs and levels behind a tap (FR-004). */
export function DeckRow({ label, cards }: { label: string; cards: LevelledCard[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1">
      <ul aria-label={label} className="grid min-w-0 flex-1 grid-cols-8 gap-1">
        {cards.map(({ level, ...card }, i) => (
          <li key={`${String(card.id)}-${String(level)}-${String(i)}`} className="min-w-0">
            <CardPicture card={card} />
          </li>
        ))}
      </ul>
      <Reveal label={`${label}: costs and levels`}>
        <CostsAndLevels cards={cards} />
      </Reveal>
    </div>
  );
}
