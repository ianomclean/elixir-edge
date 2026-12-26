import {
  useServerNow,
  useToday,
  type PanelName,
  type Today,
  type TodayState,
} from "@/lib/use-today";
import { DayRecord, Trophies } from "./DayPanel";
import { HeadlinePanel } from "./HeadlinePanel";
import { LastBattlesPanel } from "./LastBattlesPanel";
import { NemesisPanel } from "./NemesisPanel";
import { Panel, PanelBody, type PanelData } from "./Panel";
import { RacePanel } from "./RacePanel";
import { UkRankPanel } from "./UkRankPanel";
import { WarPanel } from "./WarPanel";

/** One panel's data, or the state of the whole load. */
function panelData<P extends PanelName>(state: TodayState, name: P): PanelData<Today[P]> {
  if (state.status === "loaded") return state.today[name];
  return { status: state.status === "loading" ? "loading" : "error" };
}

/** The seven panels, in the order of specs/003-today-screen FR-001. */
export function TodayScreen() {
  const { state, retry } = useToday();
  const now = useServerNow(state);

  return (
    <div className="flex flex-col gap-4">
      {state.status === "failed" && (
        <div role="alert" className="rounded-xl border border-border p-4 text-sm">
          <p>Can't load your figures. Check your connection.</p>
          <button
            type="button"
            onClick={retry}
            className="mt-3 min-h-11 rounded-md border border-current px-4 font-semibold"
          >
            Try again
          </button>
        </div>
      )}
      <Panel title="War decks today">
        <PanelBody data={panelData(state, "war")} now={now} empty="No race data yet.">
          {(war) => <WarPanel war={war} now={now} />}
        </PanelBody>
      </Panel>
      <Panel title="River race position">
        <PanelBody data={panelData(state, "race")} now={now} empty="No race data yet.">
          {(race) => <RacePanel race={race} />}
        </PanelBody>
      </Panel>
      <Panel title="Since midnight">
        <PanelBody data={panelData(state, "trophies")} now={now} empty="No trophy data yet.">
          {(trophies) => <Trophies trophies={trophies} />}
        </PanelBody>
        <PanelBody data={panelData(state, "record")} now={now} empty="No battle data yet.">
          {(record) => <DayRecord record={record} />}
        </PanelBody>
      </Panel>
      <Panel title="Last 5 battles">
        <PanelBody data={panelData(state, "lastBattles")} now={now} empty="No battle data yet.">
          {(battles) => <LastBattlesPanel battles={battles} />}
        </PanelBody>
      </Panel>
      <Panel title="Nemesis card">
        <PanelBody data={panelData(state, "nemesis")} now={now} empty="No battle data yet.">
          {(nemesis) => <NemesisPanel nemesis={nemesis} />}
        </PanelBody>
      </Panel>
      <Panel title="UK clan rank">
        <PanelBody data={panelData(state, "ukRank")} now={now} empty="No ranking data yet.">
          {(ukRank) => <UkRankPanel ukRank={ukRank} />}
        </PanelBody>
      </Panel>
      <Panel title="Latest news">
        <PanelBody data={panelData(state, "headline")} now={now} empty="No headline yet.">
          {(headline) => <HeadlinePanel headline={headline} />}
        </PanelBody>
      </Panel>
    </div>
  );
}
