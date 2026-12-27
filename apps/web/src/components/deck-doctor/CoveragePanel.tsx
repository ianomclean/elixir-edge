import { Panel } from "@/components/today/Panel";
import { CardContent } from "@/components/ui/card";
import { cardName, cardNames, type Coverage } from "@/lib/deck-doctor";
import { Sample } from "./Sample";

type Item = Coverage["items"][number];

const ITEMS: Record<Item["item"], string> = {
  hitsAir: "Cards that hit air",
  smallSpell: "Small spell",
  secondSpell: "Big spell or second spell",
  winCondition: "Win condition",
  tankKiller: "Tank killer",
  building: "Building (optional)",
};

const STATUS: Record<Item["status"], string> = {
  met: "Yes",
  gap: "Gap",
  optional: "None, and that's fine",
  unknown: "Can't be checked",
};

function ItemText({ item: { item, status, have, need, cards } }: { item: Item }) {
  const counted = status === "optional" ? "" : `, ${String(have)} of ${String(need)}`;
  return (
    <li>
      {`${ITEMS[item]}: `}
      <strong>{`${STATUS[status]}${counted}`}</strong>
      {cards.length > 0 && ` (${cardNames(cards)})`}
    </li>
  );
}

/** What the deck covers, and what it doesn't (FR-010, FR-015). */
export function CoveragePanel({ coverage }: { coverage: Coverage }) {
  const { items, unclassified, battles, claim } = coverage;
  return (
    <Panel title="What your deck covers">
      <CardContent className="flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <ItemText key={item.item} item={item} />
          ))}
        </ul>
        {unclassified.length > 0 && (
          <p>
            {`Not classified: ${unclassified.map(cardName).join(", ")}. What the deck seems to miss can't be checked.`}
          </p>
        )}
        <p>
          Checked on this deck, played in <Sample battles={battles} claim={claim} />.
        </p>
      </CardContent>
    </Panel>
  );
}
