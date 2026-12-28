import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Ideas } from "@/lib/deck-doctor";
import {
  cardsOf,
  DECK,
  idea,
  ideasOf,
  ladderBody,
  openApp,
  region,
  shown,
} from "@/test/deck-doctor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const TITLE = "A swap to try";
const open = (swaps: Ideas, path = "/deck-doctor") => openApp(path, ladderBody({ swaps }));
const picturesIn = () =>
  region(TITLE)
    .getAllByRole("img")
    .map((i) => i.getAttribute("alt"));
const next = () => region(TITLE).getByRole("button", { name: /^Idea/ });
const THREE = ideasOf(idea("Archers"), idea("Minions"), idea("Tesla"));
const COPY = "Copy new deck to Clash Royale";

describe("the swap panel (FR-013)", () => {
  it("US2 AS1: shows the card out, the card in with its level, and the reasons with their battles", async () => {
    await open(
      ideasOf(
        idea("Archers", {
          reasons: [
            {
              kind: "gap",
              text: "Only 1 of your cards hits air",
              evidence: [{ label: "34 battles", claim: "battles", battles: 34 }],
              sample: null,
            },
            {
              kind: "loss",
              text: "You lost 70% of 10 battles against Balloon, against 50% overall",
              evidence: [{ label: "10 battles", claim: "card:26000006", battles: 10 }],
              sample: null,
            },
          ],
        }),
      ),
    );
    const panel = region(TITLE);
    expect(picturesIn()).toEqual(["Card 1", "Archers"]);
    expect(panel.getByText("Take out")).toBeTruthy();
    expect(panel.getByText("Put in")).toBeTruthy();
    expect(panel.getByText("Level 13")).toBeTruthy();
    const reasons = within(panel.getByRole("list", { name: "Why" })).getAllByRole("listitem");
    expect(reasons[0]?.textContent).toContain("Only 1 of your cards hits air");
    expect(reasons[1]?.querySelector("a")?.getAttribute("href")).toBe(
      `/deck-doctor/battles?claim=card%3A26000006&deck=${DECK}&mode=ladder_pol`,
    );
  });

  it("US2 AS4: goes through the ideas and back to the first", async () => {
    await open(THREE);
    expect(next().textContent).toBe("Idea 1 of 3 · next");
    for (const card of ["Minions", "Tesla", "Archers"]) {
      fireEvent.click(next());
      expect(picturesIn()[1]).toBe(card);
    }
  });

  it("US2 AS5: has no button for the next idea when there is one", async () => {
    await open(ideasOf(idea("Archers")));
    expect(region(TITLE).queryByRole("button", { name: /^Idea/ })).toBeNull();
  });

  it("US2 AS8: says how many battles it checked when it finds none, with no copy button", async () => {
    await open(ideasOf());
    const panel = region(TITLE);
    expect(panel.getByText(/No swap found/).textContent).toContain("42 battles");
    expect(screen.queryByRole("link", { name: COPY })).toBeNull();
  });

  it("US2 AS16, US2 AS21: dates a top-player rate behind a tap, and always marks an old one", async () => {
    await open(
      ideasOf(
        idea("Tesla", {
          reasons: [
            {
              kind: "topPlayers",
              text: "Top players: 58% win, n=60",
              evidence: [],
              sample: {
                sampledAt: "2026-12-01T07:15:00.000Z",
                outOfDate: true,
                winCondition: shown(26000021, "Hog Rider", 4),
              },
            },
          ],
        }),
      ),
    );
    const panel = region(TITLE);
    expect(panel.getByText("Top players: 58% win, n=60")).toBeTruthy();
    expect(panel.getByText("Out of date")).toBeTruthy();
    expect(screen.queryByText(/1 December 2026/)).toBeNull();
    fireEvent.click(panel.getByRole("button", { name: "Which top players?" }));
    expect(
      panel.getByText("Battles of top players' Hog Rider decks with this card, 1 December 2026"),
    ).toBeTruthy();
  });

  it("tags the card to take out in the deck, its picture unchanged (FR-008)", async () => {
    await open(THREE);
    const [first, ...others] = within(screen.getByRole("list", { name: "The deck" })).getAllByRole(
      "listitem",
    );
    expect(first?.textContent).toContain("Swap");
    expect(others.some((card) => card.textContent.includes("Swap"))).toBe(false);
    expect(first?.innerHTML).not.toMatch(/opacity|grayscale|filter/);
  });
});

describe("the copy link (FR-019)", () => {
  const link = () => screen.getByRole("link", { name: COPY });

  it("US2 AS6: holds the 8 card IDs in the deck's order, the card in for the card out", async () => {
    const third = cardsOf()[2];
    if (!third) throw new Error("no card");
    await open(ideasOf(idea("Archers", { out: third })));
    expect(link().getAttribute("href")).toBe(
      "https://link.clashroyale.com/deck/en?deck=90;91;26000001;93;94;95;96;97",
    );
  });

  it("follows the idea shown", async () => {
    await open(ideasOf(idea("Archers"), idea("X", { in: { ...idea("X").in, id: 26000005 } })));
    fireEvent.click(next());
    expect(link().getAttribute("href")).toContain("deck=26000005;91;");
  });

  it("gives the opened page no access to the app and no referrer, and notes the slots", async () => {
    await open(THREE);
    expect(link().getAttribute("target")).toBe("_blank");
    expect(link().getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText("You may need to set the Evolution or Hero slot again")).toBeTruthy();
  });
});

describe("See the fix (FR-030)", () => {
  const ideas = ideasOf(
    idea("Archers"),
    idea("Arrows", { answers: [7] }),
    idea("Zap", { answers: [7] }),
  );

  it("opens at the first idea that answers the card", async () => {
    await open(ideas, "/deck-doctor?answer=7");
    expect(picturesIn()[1]).toBe("Arrows");
    expect(next().textContent).toBe("Idea 2 of 3 · next");
    expect(screen.queryByText("No swap for this card")).toBeNull();
  });

  it("says so when none does, and shows the first", async () => {
    await open(ideas, "/deck-doctor?answer=8");
    expect(screen.getByText("No swap for this card")).toBeTruthy();
    expect(picturesIn()[1]).toBe("Archers");
  });
});
