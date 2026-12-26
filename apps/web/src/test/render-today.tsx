import { act, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { TodayScreen } from "@/components/today/TodayScreen";
import type { Today } from "@/lib/use-today";
import { todayBody } from "./today";

/** Renders the Today screen over a response with the given panels, and waits for it to load. */
export async function renderToday(panels: Partial<Today>): Promise<void> {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json(todayBody(panels))));
  render(<TodayScreen />);
  await act(() => vi.advanceTimersByTimeAsync(0));
}

/** Queries within the panel with this title. */
export function panel(title: string) {
  const element = screen.getByRole("heading", { name: title }).closest("section");
  if (!element) throw new Error(`no ${title} panel`);
  return { ...within(element), text: () => element.textContent };
}
