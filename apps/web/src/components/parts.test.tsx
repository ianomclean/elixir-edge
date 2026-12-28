import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CardPicture } from "./CardPicture";
import { FetchedAt, Panel } from "./Panel";
import { Reveal } from "./Reveal";

afterEach(cleanup);

const AT = "https://api-assets.clashroyale.com/cards/300/x.png";
const KNIGHT = { id: 26000000, name: "Knight", elixirCost: 3, picture: AT, slot: null };

describe("CardPicture (FR-004, FR-005)", () => {
  it("US5 AS3: shows the picture with the card's name as its text alternative", () => {
    render(<CardPicture card={{ ...KNIGHT, level: 15 }} badge />);
    const picture = screen.getByRole("img", { name: "Knight" });
    expect(picture.getAttribute("src")).toBe(AT);
    expect(picture.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(picture.getAttribute("width")).not.toBeNull();
    expect(picture.getAttribute("height")).not.toBeNull();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("Level 15")).toBeTruthy();
  });

  it("names the Evolution or Hero form, whose picture differs", () => {
    render(<CardPicture card={{ ...KNIGHT, slot: "evolution" }} />);
    expect(screen.getByRole("img", { name: "Knight (Evolution)" })).toBeTruthy();
  });

  it("US5 AS3: shows the name in place of a picture that can't load, with cost and level", () => {
    render(<CardPicture card={{ ...KNIGHT, level: 15 }} badge />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Knight")).toBeTruthy();
    expect(screen.getByText("3 elixir")).toBeTruthy();
    expect(screen.getByText("Level 15")).toBeTruthy();
  });

  it("tries a new picture after an old one failed", () => {
    const { rerender } = render(<CardPicture card={KNIGHT} />);
    fireEvent.error(screen.getByRole("img"));
    rerender(<CardPicture card={{ ...KNIGHT, name: "Archers", picture: `${AT}?2` }} />);
    expect(screen.getByRole("img", { name: "Archers" })).toBeTruthy();
  });

  it("shows the name of a card with no picture, or that it is unknown", () => {
    render(<CardPicture card={{ ...KNIGHT, picture: null }} />);
    render(<CardPicture card={{ ...KNIGHT, picture: null, name: null }} />);
    expect(screen.getByText("Knight")).toBeTruthy();
    expect(screen.getByText("unknown card")).toBeTruthy();
  });

  it("shows ? for a card with no elixir cost, and no badge or level unless asked", () => {
    const { container, rerender } = render(
      <CardPicture card={{ ...KNIGHT, elixirCost: null }} badge />,
    );
    expect(screen.getByText("?")).toBeTruthy();
    expect(screen.getByText("elixir cost unknown")).toBeTruthy();
    rerender(<CardPicture card={KNIGHT} />);
    expect(container.textContent).toBe("");
  });
});

describe("Reveal (FR-003)", () => {
  it("US5 AS2: opens and closes by the same button, and says which it is", () => {
    render(<Reveal label="Trend">Your win rate over 10 days.</Reveal>);
    const button = screen.getByRole("button", { name: "Trend" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/over 10 days/)).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const text = screen.getByText(/over 10 days/);
    expect(
      document.getElementById(button.getAttribute("aria-controls") ?? "")?.contains(text),
    ).toBe(true);
    fireEvent.click(button);
    expect(screen.queryByText(/over 10 days/)).toBeNull();
  });
});

describe("a panel's freshness (FR-003)", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");

  it("keeps when it was fetched behind a tap", () => {
    render(
      <Panel title="Clan war">
        <FetchedAt fetchedAt="2026-12-10T11:45:00.000Z" stale={false} now={now} />
      </Panel>,
    );
    expect(screen.getByRole("region", { name: "Clan war" })).toBeTruthy();
    expect(screen.queryByText("Fetched 11:45")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "When was this fetched?" }));
    expect(screen.getByText("Fetched 11:45")).toBeTruthy();
    expect(screen.queryByText("Out of date")).toBeNull();
  });

  it("always shows that figures are out of date", () => {
    render(<FetchedAt fetchedAt="2026-12-09T11:45:00.000Z" stale now={now} />);
    expect(screen.getByText("Out of date")).toBeTruthy();
  });
});
