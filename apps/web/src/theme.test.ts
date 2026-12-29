import { describe, expect, it } from "vitest";
import page from "../index.html?raw";
import config from "../vite.config.ts?raw";
import css from "./index.css?raw";

const colour = (name: string): string => {
  const value = new RegExp(`--color-${name}: (#[0-9a-f]{6});`).exec(css)?.[1];
  if (value === undefined) throw new Error(`no colour ${name}`);
  return value;
};

/** WCAG 2.2 relative luminance. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [light = 0, dark = 0] = [luminance(colour(a)), luminance(colour(b))].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const TEXT = ["foreground", "muted-foreground", "gold", "win-text", "loss-text", "good"];

describe("the look (FR-001, SC-007)", () => {
  it.each([
    ["background", "#0b1530"],
    ["card", "#16264a"],
    ["inset", "#0f1c3c"],
    ["gold", "#f5b83d"],
    ["win", "#4c8dff"],
    ["loss", "#ff7a45"],
    ["good", "#7ed0a0"],
    ["elixir", "#d33fd6"],
  ])("has the spec's %s colour", (name, hex) => {
    expect(colour(name)).toBe(hex);
  });

  it.each(TEXT)("%s text can be read on every background", (text) => {
    for (const on of ["background", "card", "inset"]) {
      expect(contrast(text, on), on).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(["gold", "win", "loss", "good", "elixir"])("dark text can be read on %s", (on) => {
    expect(contrast("ink", on)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["gold", "win", "loss", "good"])("a %s bar or outline stands out on a panel", (line) => {
    for (const on of ["card", "inset"]) expect(contrast(line, on), on).toBeGreaterThanOrEqual(3);
  });

  it("rounds panels by 16 pixels, and takes no font from another site", () => {
    expect(css).toContain("--radius-xl: 1rem;");
    expect(css).toContain('--font-display: "Luckiest Guy"');
    expect(css).not.toMatch(/https?:|url\(/);
  });

  it("matches the browser's bar and the installed app to the background", () => {
    expect(page).toContain('name="theme-color" content="#0b1530"');
    expect(config.match(/_color: "(#[0-9a-f]{6})"/g)).toEqual([
      '_color: "#0b1530"',
      '_color: "#0b1530"',
    ]);
  });
});
