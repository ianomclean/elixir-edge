import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { FAN_CONTENT_NOTICE } from "./components/Footer";
import { FRESH, todayBody } from "./test/today";

const TITLES = [
  "Clan war",
  "Since midnight",
  "Today's nemesis",
  "Last 5 battles",
  "Latest news",
  "UK clan rank",
];

type Reply = () => Promise<Response>;
const ok =
  (body: unknown): Reply =>
  () =>
    Promise.resolve(Response.json(body));
let today: Reply;
const fetchMock = vi.fn((url: string) =>
  url === "/api/today" ? today() : Promise.resolve(Response.json({ version: "0.1.0", db: "ok" })),
);
const todayCalls = () => fetchMock.mock.calls.filter(([url]) => url === "/api/today").length;

/** Lets every pending request settle. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const panel = (title: string) => {
  const element = screen.getByRole("heading", { name: title }).closest("section");
  if (!element) throw new Error(`no ${title} panel`);
  return within(element);
};
const notice = () => screen.getByTestId("fan-content-notice").textContent;

beforeEach(() => {
  today = ok(todayBody());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("the Today screen", () => {
  it("shows the panels in the order of F4b FR-025, with the system status below", async () => {
    render(<App />);
    await settle();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([...TITLES, "System status"]);
    expect(screen.getByTestId("health").textContent).toBe("API v0.1.0 · database ok");
  });

  it("says it is loading, with the notice, before anything has arrived (FR-022)", async () => {
    today = () => new Promise(() => undefined);
    render(<App />);
    for (const title of TITLES) expect(panel(title).getAllByText("Loading…")).not.toHaveLength(0);
    expect(notice()).toBe(FAN_CONTENT_NOTICE);
    await settle();
  });

  it("says a panel has no data rather than showing zero", async () => {
    render(<App />);
    await settle();
    for (const title of TITLES) {
      expect(panel(title).getAllByText(/^No .* yet\.$/), title).not.toHaveLength(0);
      expect(panel(title).queryByText(/\b0\b/), title).toBeNull();
    }
  });

  it("says one panel can't load without affecting the others (FR-011)", async () => {
    today = ok(todayBody({ race: { status: "error" } }));
    render(<App />);
    await settle();
    expect(panel("Clan war").getByText("Can't load this right now.")).toBeTruthy();
    expect(panel("Since midnight").queryByText("Can't load this right now.")).toBeNull();
  });

  it.each<[string, Reply]>([
    ["offline", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["signed out", () => Promise.resolve(Response.json({ error: "forbidden" }, { status: 403 }))],
    ["not JSON", () => Promise.resolve(new Response("<html>"))],
    ["not the contract", ok({ generatedAt: "now" })],
  ])("says it can't load when %s, keeping the notice", async (_name, reply) => {
    today = reply;
    render(<App />);
    await settle();
    expect(screen.getByRole("alert").textContent).toMatch(/Can't load your figures/);
    for (const title of TITLES) {
      expect(panel(title).getAllByText("Can't load this right now.")).not.toHaveLength(0);
    }
    expect(notice()).toBe(FAN_CONTENT_NOTICE);
  });

  it("marks old data without a tap, and says when it was fetched after one (FR-011)", async () => {
    today = ok(
      todayBody({
        war: { status: "training", ...FRESH },
        lastBattles: {
          status: "ok",
          battles: [],
          fetchedAt: "2026-12-09T09:45:00.000Z",
          stale: true,
        },
      }),
    );
    render(<App />);
    await settle();
    expect(panel("Clan war").queryByText("Out of date")).toBeNull();
    expect(panel("Last 5 battles").getByText("Out of date")).toBeTruthy();
    fireEvent.click(
      panel("Last 5 battles").getByRole("button", { name: "When was this fetched?" }),
    );
    expect(panel("Last 5 battles").getByText(/Fetched 9 Dec, 09:45/)).toBeTruthy();
  });
});

describe("the tab bar (specs/006-deck-doctor-v2 FR-002)", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it.each([
    ["/", "Today", "Today"],
    ["/deck-doctor", "Deck doctor", "Deck doctor"],
    ["/deck-doctor/battles?claim=battles", "Deck doctor", "Battles"],
  ])("US5 AS1: at %s marks %s, under one title, with the notice", async (path, tab, title) => {
    window.history.replaceState(null, "", path);
    render(<App />);
    const tabs = within(screen.getByRole("navigation", { name: "Screens" })).getAllByRole("link");
    expect(tabs.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Today", "/"],
      ["Deck doctor", "/deck-doctor"],
    ]);
    const current = tabs.filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.textContent)).toEqual([tab]);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([title]);
    expect(notice()).toBe(FAN_CONTENT_NOTICE);
    await settle();
  });

  it("has no Clan tab until there is a Clan screen", async () => {
    render(<App />);
    expect(screen.queryByRole("link", { name: "Clan" })).toBeNull();
    await settle();
  });
});

describe("coming back to the screen (FR-013)", () => {
  const setVisibility = (state: DocumentVisibilityState) => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  };
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads the figures again when it becomes visible, not when it is hidden", async () => {
    render(<App />);
    await settle();
    expect(todayCalls()).toBe(1);
    setVisibility("hidden");
    expect(todayCalls()).toBe(1);
    setVisibility("visible");
    expect(todayCalls()).toBe(2);
    await settle();
  });

  it("loads them again when restored from the back-forward cache, only then", async () => {
    render(<App />);
    await settle();
    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    });
    expect(todayCalls()).toBe(1);
    act(() => {
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    expect(todayCalls()).toBe(2);
    await settle();
  });

  it("removes the old figures when the refresh fails, for example offline", async () => {
    today = ok(todayBody({ war: { status: "training", ...FRESH } }));
    render(<App />);
    await settle();
    expect(screen.getByText("No war today")).toBeTruthy();
    today = () => Promise.reject(new TypeError("Failed to fetch"));
    setVisibility("visible");
    await settle();
    expect(screen.queryByText("No war today")).toBeNull();
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("keeps the newest answer when an older one arrives late", async () => {
    let late: (res: Response) => void = () => undefined;
    today = () => new Promise((resolve) => (late = resolve));
    render(<App />);
    today = ok(todayBody({ war: { status: "training", ...FRESH } }));
    setVisibility("visible");
    await settle();
    late(Response.json(todayBody()));
    await settle();
    expect(screen.getByText("No war today")).toBeTruthy();
  });

  it("tries again from the button after a failure", async () => {
    today = () => Promise.reject(new TypeError("Failed to fetch"));
    render(<App />);
    await settle();
    today = ok(todayBody());
    act(() => {
      screen.getByRole("button", { name: "Try again" }).click();
    });
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
