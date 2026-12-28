import { useEffect, type ReactNode } from "react";
import { BattlesScreen } from "./components/deck-doctor/BattlesScreen";
import { LadderTab } from "./components/deck-doctor/LadderTab";
import { Tabs } from "./components/deck-doctor/Tabs";
import { WarTab } from "./components/deck-doctor/WarTab";
import { Layout, ScreenTitle } from "./components/Layout";
import { SystemStatus } from "./components/SystemStatus";
import { TodayScreen } from "./components/today/TodayScreen";
import { BATTLES_PATH, DECK_DOCTOR_PATH, modeNamed } from "./lib/deck-doctor";

interface Screen {
  /** Of the page. Never the game's or its maker's trademarks (constitution II). */
  title: string;
  content: ReactNode;
}

/** The screen at a path. Links are plain ones, so the back button works without a router. */
function screenAt({ pathname, search }: Location): Screen {
  const query = new URLSearchParams(search);
  if (pathname === DECK_DOCTOR_PATH) {
    const isWar = query.get("tab") === "war";
    return {
      title: "Deck doctor · Elixir Edge",
      content: (
        <>
          <ScreenTitle>Deck doctor</ScreenTitle>
          <Tabs current={isWar ? "war" : "ladder"} />
          {isWar ? (
            <WarTab />
          ) : (
            <LadderTab answer={query.has("answer") ? Number(query.get("answer")) : null} />
          )}
        </>
      ),
    };
  }
  if (pathname === BATTLES_PATH) {
    const page = Number(query.get("page") ?? 1);
    return {
      title: "Battles · Deck doctor · Elixir Edge",
      content: (
        <>
          <ScreenTitle>Battles</ScreenTitle>
          <BattlesScreen
            claim={query.get("claim") ?? ""}
            deck={query.get("deck")}
            mode={modeNamed(query.get("mode"))}
            page={page}
          />
        </>
      ),
    };
  }
  return {
    title: "Elixir Edge",
    content: (
      <>
        <ScreenTitle>Today</ScreenTitle>
        <TodayScreen />
        <SystemStatus />
      </>
    ),
  };
}

export function App() {
  const { title, content } = screenAt(window.location);
  useEffect(() => {
    document.title = title;
  }, [title]);

  return <Layout pathname={window.location.pathname}>{content}</Layout>;
}
