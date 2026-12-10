import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

// Constitution quality bar: WCAG 2.2 AA. axe checks every rule tagged up to 2.2 AA.
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

for (const path of ["/", "/some/deep/link"]) {
  test(`${path} has no WCAG 2.2 AA violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByTestId("fan-content-notice")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
    const summary = results.violations.map((v) => `${v.id} (${v.impact ?? "?"}): ${v.help}`);
    expect(summary).toEqual([]);
  });
}
