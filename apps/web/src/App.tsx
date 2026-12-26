import { useEffect, type ReactNode } from "react";
import { BattlesScreen } from "./components/deck-doctor/BattlesScreen";
import { DeckDoctorScreen } from "./components/deck-doctor/DeckDoctorScreen";
import { Layout } from "./components/Layout";
import { SystemStatus } from "./components/SystemStatus";
import { TodayScreen } from "./components/today/TodayScreen";
import { BATTLES_PATH, DECK_DOCTOR_PATH } from "./lib/deck-doctor";

interface Screen {
  /** Of the page. Never the game's or its maker's trademarks (constitution II). */
  title: string;
  content: ReactNode;
}

/** The screen at a path. Links are plain ones, so the back button works without a router. */
function screenAt({ pathname, search }: Location): Screen {
  const query = new URLSearchParams(search);
  if (pathname === DECK_DOCTOR_PATH) {
    return {
      title: "Deck doctor · Elixir Edge",
      content: <DeckDoctorScreen deck={query.get("deck")} />,
    };
  }
  if (pathname === BATTLES_PATH) {
    const page = Number(query.get("page") ?? 1);
    return {
      title: "Battles · Deck doctor · Elixir Edge",
      content: (
        <BattlesScreen claim={query.get("claim") ?? ""} deck={query.get("deck")} page={page} />
      ),
    };
  }
  return {
    title: "Elixir Edge",
    content: (
      <>
        <TodayScreen />
        <SystemStatus />
      </>
    ),
  };
}

const LINKS = [
  { href: "/", text: "Today" },
  { href: DECK_DOCTOR_PATH, text: "Deck doctor" },
];

export function App() {
  const { title, content } = screenAt(window.location);
  const inDoctor = window.location.pathname.startsWith(DECK_DOCTOR_PATH);
  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <Layout>
      <div className="flex flex-col gap-4">
        <nav aria-label="Screens" className="flex gap-2 text-sm font-semibold">
          {LINKS.map(({ href, text }) => (
            <a
              key={href}
              href={href}
              aria-current={inDoctor === (href !== "/") ? "page" : undefined}
              className="flex min-h-11 items-center rounded-md border border-border px-4 aria-[current=page]:border-current"
            >
              {text}
            </a>
          ))}
        </nav>
        {content}
      </div>
    </Layout>
  );
}
