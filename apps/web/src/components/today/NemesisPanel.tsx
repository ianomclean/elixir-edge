import { plural } from "@/lib/format";
import type { Today } from "@/lib/use-today";
import { Figure } from "./Figure";
import type { Loaded } from "./Panel";

const REASONS = {
  too_few_battles: "No card has been in 6 or more of your battles in the last 30 days.",
  none_above_overall:
    "No card beats you more often than your overall loss rate in the last 30 days.",
};

const rate = (percent: number, battles: number, overall = "") =>
  `${String(percent)}% lost${overall}, ${plural(battles, "battle", "battles")}`;

/** The nemesis card, both loss rates and the battles behind each (FR-010, FR-024). */
export function NemesisPanel({ nemesis }: { nemesis: Loaded<Today["nemesis"]> }) {
  switch (nemesis.status) {
    case "none":
      return <p>{REASONS[nemesis.reason]}</p>;
    case "name_unavailable":
      return <p>The card's name is not available yet.</p>;
    case "ok":
      return (
        <>
          <Figure>{nemesis.card}</Figure>
          <p>{rate(nemesis.lossPercent, nemesis.battles)}</p>
          <p>{rate(nemesis.overallLossPercent, nemesis.overallBattles, " overall")}</p>
          <p>Last 30 days</p>
        </>
      );
  }
}
