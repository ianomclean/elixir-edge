import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { FAN_CONTENT_NOTICE } from "@/components/Footer";
import { ladderBody, openApp } from "@/test/deck-doctor";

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
    await openApp("/deck-doctor", ladderBody());
    expect(screen.getByRole("link", { name: "Today" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Deck doctor" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  it("has a page title of its own, without trademarks (FR-028)", async () => {
    await openApp("/deck-doctor", ladderBody());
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
    await openApp("/deck-doctor", ladderBody());
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/42/)).toBeNull();
  });
});
