import { useState } from "react";
import { cardName, type LevelledCard, type ShownCard, type ShownDeckCard } from "@/lib/deck-doctor";
import { cn } from "@/lib/utils";

export type PicturedCard = ShownCard &
  Partial<Pick<ShownDeckCard, "slot">> &
  Partial<Pick<LevelledCard, "level">>;

interface Props {
  card: PicturedCard;
  /** Shows the elixir cost over the corner. Small pictures and those in a swap leave it out. */
  badge?: boolean;
  className?: string | undefined;
}

/**
 * A card as the game's own picture, whole and unchanged (specs/006-deck-doctor-v2 FR-004), or its name
 * where there is no picture. The width comes from `className`; the shape never changes, so a picture
 * that arrives late moves nothing.
 */
export function CardPicture({ card, badge = false, className }: Props) {
  const { elixirCost, level, picture } = card;
  const [failed, setFailed] = useState<string | null>(null);
  const name = cardName(card);
  return (
    <span className={cn("relative flex w-full min-w-0 flex-col items-center gap-1", className)}>
      {picture !== null && picture !== failed ? (
        <img
          src={picture}
          alt={name}
          width={285}
          height={420}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-auto w-full"
          onError={() => {
            setFailed(picture);
          }}
        />
      ) : (
        <span className="flex aspect-[285/420] w-full items-center justify-center overflow-hidden rounded-md bg-inset p-0.5 text-center text-[0.625rem] leading-tight font-semibold wrap-anywhere">
          <span className="line-clamp-3">{name}</span>
        </span>
      )}
      {badge && (
        <span className="absolute -top-1.5 -left-1.5 flex size-6 items-center justify-center rounded-full bg-elixir text-sm font-bold text-ink">
          <span aria-hidden="true">{elixirCost ?? "?"}</span>
          <span className="sr-only">
            {elixirCost === null ? "elixir cost unknown" : `${String(elixirCost)} elixir`}
          </span>
        </span>
      )}
      {level !== undefined && <span className="text-xs">{`Level ${String(level)}`}</span>}
    </span>
  );
}
