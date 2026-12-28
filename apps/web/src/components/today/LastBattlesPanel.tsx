import { CardPicture } from "@/components/CardPicture";
import { cardName } from "@/lib/deck-doctor";
import { ukTime } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import type { Loaded } from "./Panel";

type LastBattles = Loaded<Today["lastBattles"]>;
type Battle = LastBattles["battles"][number];

const BADGES = {
  win: { letter: "W", word: "Win", className: "bg-win" },
  loss: { letter: "L", word: "Loss", className: "bg-loss" },
  draw: { letter: "D", word: "Draw", className: "bg-muted-foreground" },
};
const MODES = {
  ladder: "Ladder",
  path_of_legends: "Path of Legends",
  war: "War",
  other: "Other",
};

const signed = (change: number) =>
  change === 0 ? "0" : `${change > 0 ? "+" : "−"}${String(Math.abs(change))}`;

function BattleRow({ battle, now }: { battle: Battle; now: Date }) {
  const { result, ownCrowns, opponentCrowns, mode, time, opponent, trophyChange } = battle;
  const badge = BADGES[result];
  const card = opponent.status === "win_condition" ? opponent.card : null;
  return (
    <li className="flex items-center gap-3 rounded-xl bg-inset px-3 py-2">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-lg font-bold text-ink",
          badge.className,
        )}
      >
        <span aria-hidden="true">{badge.letter}</span>
        <span className="sr-only">{badge.word}</span>
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">
          {`${String(ownCrowns)}–${String(opponentCrowns)} · ${MODES[mode]}`}
        </p>
        <p className="text-muted-foreground">
          {`${ukTime(time, now)}${card ? ` · vs ${cardName(card)}` : ""}`}
        </p>
      </div>
      {card && <CardPicture card={card} className="w-7 shrink-0" />}
      <span className="w-9 shrink-0 text-right text-sm font-bold">
        {trophyChange !== null && (
          <>
            {signed(trophyChange)}
            <span className="sr-only"> trophies</span>
          </>
        )}
      </span>
    </li>
  );
}

/** The owner's 5 most recent battles, newest first (FR-031). */
export function LastBattlesPanel({ battles, now }: { battles: LastBattles; now: Date }) {
  if (battles.battles.length === 0) return <p className="text-sm">No battles stored yet</p>;
  return (
    <ol className="flex flex-col gap-2">
      {battles.battles.map((battle, i) => (
        <BattleRow key={i} battle={battle} now={now} />
      ))}
    </ol>
  );
}
