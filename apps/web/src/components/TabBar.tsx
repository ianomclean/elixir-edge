import type { ReactNode } from "react";
import { DECK_DOCTOR_PATH } from "@/lib/deck-doctor";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-6 fill-none stroke-current stroke-2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

const TABS = [
  {
    href: "/",
    name: "Today",
    icon: (
      <Icon>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
      </Icon>
    ),
  },
  {
    href: DECK_DOCTOR_PATH,
    name: "Deck doctor",
    icon: (
      <Icon>
        <rect x="4" y="6" width="10" height="14" rx="2" />
        <path d="M9 3h9a2 2 0 0 1 2 2v11M9 10v6M6 13h6" />
      </Icon>
    ),
  },
];

/**
 * The bar at the bottom of every screen (specs/006-deck-doctor-v2 FR-002). Plain links, so the back
 * button works without a router. The Clan tab comes with F5's screen.
 */
export function TabBar({ pathname }: { pathname: string }) {
  const current = pathname.startsWith(DECK_DOCTOR_PATH) ? DECK_DOCTOR_PATH : "/";
  return (
    <nav
      aria-label="Screens"
      className="fixed inset-x-0 bottom-0 z-10 h-16 border-t border-border bg-card"
    >
      <div className="mx-auto flex h-full max-w-2xl">
        {TABS.map(({ href, name, icon }) => (
          <a
            key={href}
            href={href}
            aria-current={href === current ? "page" : undefined}
            className="flex flex-1 flex-col items-center justify-center gap-0.5 border-t-4 border-transparent text-xs font-semibold text-muted-foreground aria-[current=page]:border-gold aria-[current=page]:text-gold"
          >
            {icon}
            <span>{name}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}
