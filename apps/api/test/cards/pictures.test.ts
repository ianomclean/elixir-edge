import { describe, expect, it } from "vitest";
import { cardPictures, pictureAddress, pictureFor } from "../../src/cards/pictures";

const GOOD = "https://api-assets.clashroyale.com/cards/300/x.png";

describe("pictureAddress (FR-033)", () => {
  it("accepts HTTPS from exactly the API's picture host", () => {
    expect(pictureAddress(GOOD)).toBe(GOOD);
  });

  it.each([
    ["HTTP", GOOD.replace("https", "http")],
    ["another host", "https://example.com/cards/300/x.png"],
    ["a host that only starts the same", "https://api-assets.clashroyale.com.example.com/x.png"],
    ["a host below it", "https://x.api-assets.clashroyale.com/x.png"],
    ["another port", "https://api-assets.clashroyale.com:8443/x.png"],
    ["a user name", "https://user@api-assets.clashroyale.com/x.png"],
    ["a password", "https://:secret@api-assets.clashroyale.com/x.png"],
    ["a script", "javascript:alert(1)"],
    ["no address", "x.png"],
    ["an empty one", ""],
    ["a number", 5],
    ["over 300 characters", `${GOOD}?${"x".repeat(300)}`],
  ])("refuses %s", (_name, value) => {
    expect(pictureAddress(value)).toBeNull();
  });

  it("accepts 300 characters", () => {
    expect(pictureAddress(GOOD.padEnd(300, "x"))).not.toBeNull();
  });
});

describe("cardPictures", () => {
  it("takes each of the three pictures", () => {
    const iconUrls = { medium: GOOD, evolutionMedium: `${GOOD}?e`, heroMedium: `${GOOD}?h` };
    expect(cardPictures(iconUrls)).toEqual({
      picture: GOOD,
      pictureEvolution: `${GOOD}?e`,
      pictureHero: `${GOOD}?h`,
      rejected: false,
    });
  });

  it.each([undefined, null, {}, { medium: null }])(
    "has none, and nothing wrong, for %j",
    (urls) => {
      expect(cardPictures(urls)).toEqual({
        picture: null,
        pictureEvolution: null,
        pictureHero: null,
        rejected: false,
      });
    },
  );

  it("leaves out a bad one and keeps the others", () => {
    const found = cardPictures({ medium: GOOD, heroMedium: "https://example.com/x.png" });
    expect(found).toMatchObject({ picture: GOOD, pictureHero: null, rejected: true });
  });

  it("says so when the addresses aren't an object", () => {
    expect(cardPictures("x")).toMatchObject({ picture: null, rejected: true });
  });
});

describe("pictureFor (FR-004)", () => {
  const all = { picture: "s", pictureEvolution: "e", pictureHero: "h" };
  it("is the slot's own picture", () => {
    expect([null, "evolution" as const, "hero" as const].map((s) => pictureFor(all, s))).toEqual([
      "s",
      "e",
      "h",
    ]);
  });

  it("is the standard one when the slot has none", () => {
    const standard = { picture: "s", pictureEvolution: null, pictureHero: null };
    expect(pictureFor(standard, "evolution")).toBe("s");
    expect(pictureFor(standard, "hero")).toBe("s");
    expect(pictureFor({ ...standard, picture: null }, "hero")).toBeNull();
  });
});
