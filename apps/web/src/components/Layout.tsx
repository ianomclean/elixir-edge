import type { ReactNode } from "react";
import { Footer } from "./Footer";
import { TabBar } from "./TabBar";

/** A screen's one main heading, in the display font. */
export function ScreenTitle({ children }: { children: ReactNode }) {
  return <h1 className="font-display text-3xl">{children}</h1>;
}

/**
 * Every page renders inside this layout, so every page carries the footer notice and the tab bar. The
 * space at the bottom is the bar's own height, so it never covers the notice.
 */
export function Layout({ pathname, children }: { pathname: string; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col pb-16">
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-6">
        {children}
      </main>
      <Footer />
      <TabBar pathname={pathname} />
    </div>
  );
}
