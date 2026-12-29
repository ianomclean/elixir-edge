import {
  useServerNow,
  useToday,
  type PanelName,
  type Today,
  type TodayState,
} from "@/lib/use-today";
import { LoadFailed } from "../LoadFailed";
import { DayRecord } from "./DayPanel";
import { HeadlinePanel } from "./HeadlinePanel";
import { LastBattlesPanel } from "./LastBattlesPanel";
import { NemesisPanel } from "./NemesisPanel";
import { TodayPanel, type PanelData } from "./Panel";
import { TodayHeader } from "./TodayHeader";
import { UkRankPanel } from "./UkRankPanel";
import { WarPanel } from "./WarPanel";

/** One panel's data, or the state of the whole load. */
function panelData<P extends PanelName>(state: TodayState, name: P): PanelData<Today[P]> {
  if (state.status === "loaded") return state.data[name];
  return { status: state.status === "loading" ? "loading" : "error" };
}

/** The Today screen's panels, in the order of specs/006-deck-doctor-v2 FR-025. */
export function TodayScreen() {
  const { state, retry } = useToday();
  const now = useServerNow(state);

  return (
    <div className="flex flex-col gap-4">
      <TodayHeader trophies={panelData(state, "trophies")} now={now} />
      {state.status === "failed" && <LoadFailed retry={retry} />}
      <WarPanel war={panelData(state, "war")} race={panelData(state, "race")} now={now} />
      <div className="grid grid-cols-2 gap-4">
        <TodayPanel
          title="Since midnight"
          data={panelData(state, "record")}
          now={now}
          empty="No battle data yet."
        >
          {(record) => <DayRecord record={record} />}
        </TodayPanel>
        <TodayPanel
          title="Today's nemesis"
          data={panelData(state, "nemesis")}
          now={now}
          empty="No battle data yet."
        >
          {(nemesis) => <NemesisPanel nemesis={nemesis} />}
        </TodayPanel>
      </div>
      <TodayPanel
        title="Last 5 battles"
        data={panelData(state, "lastBattles")}
        now={now}
        empty="No battle data yet."
      >
        {(battles) => <LastBattlesPanel battles={battles} now={now} />}
      </TodayPanel>
      <TodayPanel
        title="News"
        data={panelData(state, "headline")}
        now={now}
        empty="No headline yet."
      >
        {(headline) => <HeadlinePanel headline={headline} />}
      </TodayPanel>
      <TodayPanel
        title="Clan UK rank"
        data={panelData(state, "ukRank")}
        now={now}
        empty="No ranking data yet."
      >
        {(ukRank) => <UkRankPanel ukRank={ukRank} />}
      </TodayPanel>
    </div>
  );
}
