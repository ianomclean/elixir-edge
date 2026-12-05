import type { ReactNode } from "react";
import { Footer } from "./Footer";

/** Every page renders inside this layout, so every page carries the footer notice. */
export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border px-4 py-4">
        <h1 className="mx-auto max-w-2xl text-xl font-bold">Elixir Edge</h1>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">{children}</main>
      <Footer />
    </div>
  );
}
