import { expect, test } from "./fixtures";

// Plain fetch, so none of the test's default headers (which carry a token) are sent.
test("without an Access token every path is refused", async ({ baseURL }) => {
  for (const path of ["/", "/api/health", "/manifest.webmanifest", "/some/deep/link"]) {
    const res = await fetch(new URL(path, baseURL));
    expect(res.status, path).toBe(403);
  }
});

test("pages carry the security headers and load under the CSP", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  const res = await page.goto("/");
  const headers = res?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("script-src 'self'");
  expect(headers["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  await expect(page.getByTestId("health")).toHaveText(/database ok/);
  expect(errors.filter((e) => /Content Security Policy/i.test(e))).toEqual([]);
});
