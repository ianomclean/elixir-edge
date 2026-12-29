import { CardPicture } from "@/components/CardPicture";
import { Reveal } from "@/components/Reveal";
import { cardName, DECK_DOCTOR_PATH } from "@/lib/deck-doctor";
import { plural } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import type { Loaded } from "./Panel";

const REASONS = {
  too_few_battles: {
    text: "Too few battles to tell",
    why: "No card has been in 6 or more of your battles in the last 30 days.",
  },
  none_above_overall: {
    text: "No card stands out",
    why: "No card beats you more often than your overall loss rate in the last 30 days.",
  },
};

const rate = (percent: number, battles: number) =>
  `${String(percent)}% of ${plural(battles, "battle", "battles")}`;

/** The card the owner loses to most, and the way to its fix (FR-029, FR-030). */
export function NemesisPanel({ nemesis }: { nemesis: Loaded<Today["nemesis"]> }) {
  switch (nemesis.status) {
    case "none":
      return (
        <div className="flex flex-wrap items-center text-sm">
          <p>{REASONS[nemesis.reason].text}</p>
          <Reveal label="Why is there no nemesis?">{REASONS[nemesis.reason].why}</Reveal>
        </div>
      );
    case "name_unavailable":
      return <p className="text-sm">The card's name is not available yet.</p>;
    case "ok": {
      const { card, lossPercent, losses, battles, overallLossPercent, overallBattles } = nemesis;
      return (
        <div className="flex flex-col items-center gap-1 text-center text-sm">
          <CardPicture card={card} className="w-14" />
          <span className="font-semibold">{cardName(card)}</span>
          <p>
            <span className="block font-display text-2xl leading-tight">
              {`${String(losses)} of ${String(battles)}`}
            </span>{" "}
            <span className="block">battles lost against it</span>
          </p>
          <div className="flex flex-wrap items-center justify-center">
            <span className="text-muted-foreground">last 30 days</span>
            <Reveal label="Compared with your other battles">
              {`You lost ${rate(lossPercent, battles)} against it, and ${rate(overallLossPercent, overallBattles)} overall`}
            </Reveal>
          </div>
          <a
            href={`${DECK_DOCTOR_PATH}?answer=${String(card.id)}`}
            className="flex min-h-11 items-center font-bold text-gold underline underline-offset-2"
          >
            See the fix
          </a>
        </div>
      );
    }
  }
}
