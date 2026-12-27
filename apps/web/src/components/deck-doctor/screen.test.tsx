import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { FAN_CONTENT_NOTICE } from "@/components/Footer";
import { DECK, openApp, overviewBody, panel } from "@/test/deck-doctor";

const notice = () => screen.getByTestId("fan-content-notice").textContent;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("the Deck doctor screen", () => {
  it("is linked from the Today screen, and back (FR-001)", async () => {
    await openApp("/", {});
    const link = screen.getByRole("link", { name: "Deck doctor" });
    expect(link.getAttribute("href")).toBe("/deck-doctor");
    expect(link.getAttribute("aria-current")).toBeNull();
    cleanup();
    await openApp("/deck-doctor", overviewBody());
    expect(screen.getByRole("link", { name: "Today" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Deck doctor" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  it("opens on all decks, with the dates they cover in UK time (FR-003, FR-005)", async () => {
    const fetched = await openApp("/deck-doctor", overviewBody());
    expect(fetched.mock.calls).toEqual([["/api/deck-doctor", expect.anything()]]);
    expect(screen.getByRole("heading", { name: "All decks" })).toBeTruthy();
    // 23:30 UTC on 30 June is 1 July in the UK.
    expect(screen.getByText(/^12 battles, from 1 July 2026 to 9 December 2026\./)).toBeTruthy();
  });

  it("lists each deck with its cards, battles and elixir, linked to its own view (FR-002)", async () => {
    await openApp("/deck-doctor", overviewBody());
    const [deck, battles] = panel("Your decks").getAllByRole("link");
    if (!deck || !battles) throw new Error("no links");
    expect(battles.getAttribute("href")).toBe(`/deck-doctor/battles?claim=battles&deck=${DECK}`);
    expect(deck.textContent).toMatch(/^Knight \(Evolution\), unknown card, Card 1, /);
    expect(deck.getAttribute("href")).toBe(`/deck-doctor?deck=${DECK}`);
    expect(panel("Your decks").text()).toContain("Average elixir 3.1, n=12");
    expect(panel("Your decks").text()).toContain("Last played 9 December 2026");
  });

  it("names the cards not classified yet, and says nothing when there are none (FR-015)", async () => {
    const first = { id: 26999998, name: "New Card" };
    await openApp("/deck-doctor", overviewBody({ unclassified: [first] }));
    expect(screen.getByText("1 card not classified yet: New Card.")).toBeTruthy();
    cleanup();
    const second = { id: 26999999, name: "Newer Card" };
    await openApp("/deck-doctor", overviewBody({ unclassified: [first, second] }));
    expect(screen.getByText("2 cards not classified yet: New Card, Newer Card.")).toBeTruthy();
    cleanup();
    await openApp("/deck-doctor", overviewBody());
    expect(screen.queryByText(/not classified yet/)).toBeNull();
  });

  it("says which cards an average leaves out", async () => {
    const [deck] = overviewBody().decks;
    if (!deck) throw new Error("no deck");
    const mirror = { id: 28000006, name: "Mirror" };
    await openApp(
      "/deck-doctor",
      overviewBody({
        decks: [
          { ...deck, elixir: { average: 3, leftOut: [mirror] } },
          { ...deck, deck: "other", elixir: { average: null, leftOut: [mirror] } },
        ],
      }),
    );
    expect(panel("Your decks").text()).toContain("3.0 (without Mirror: no elixir cost)");
    expect(panel("Your decks").text()).toContain("Average elixir not known yet");
  });

  it("shows no figure before the first battle", async () => {
    await openApp("/deck-doctor", overviewBody({ range: null, decks: [] }));
    expect(screen.getByText("No battles to work from yet.")).toBeTruthy();
    expect(panel("Your decks").text()).toContain("No decks yet");
    expect(screen.getByRole("main").textContent).not.toMatch(/%|n=/);
  });

  it("has a page title of its own, without trademarks (FR-028)", async () => {
    await openApp("/deck-doctor", overviewBody());
    expect(document.title).toBe("Deck doctor · Elixir Edge");
    expect(document.title).not.toMatch(/clash|royale|supercell/i);
  });

  it("says it is loading, with the notice (FR-028)", () => {
    window.history.replaceState(null, "", "/deck-doctor");
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    render(<App />);
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(notice()).toBe(FAN_CONTENT_NOTICE);
  });

  it.each([
    ["signed out", { error: "forbidden" }, 403],
    ["failed", { error: "x" }, 500],
    ["not the contract", { decks: [] }, 200],
  ])("says it can't load when %s, keeping the notice", async (_name, body, status) => {
    await openApp("/deck-doctor", body, status);
    expect(screen.getByRole("alert").textContent).toMatch(/Can't load your figures/);
    expect(notice()).toBe(FAN_CONTENT_NOTICE);
  });

  it("shows no saved figures once offline", async () => {
    await openApp("/deck-doctor", overviewBody());
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/12 battles/)).toBeNull();
  });
});
