import { expect, test } from "./fixtures";

// Plain fetch, so none of the test's default headers (which carry a token) are sent. Locally the
// Worker refuses with 403; on a preview, Cloudflare Access answers first with a redirect to its
// sign-in page (or a 403). Either way the app itself must never be served.
test("without an Access token every path is refused", async ({ baseURL }) => {
  for (const path of ["/", "/api/health", "/manifest.webmanifest", "/some/deep/link"]) {
    const res = await fetch(new URL(path, baseURL), { redirect: "manual" });
    expect([302, 403], `${path} answered ${String(res.status)}`).toContain(res.status);
    if (res.status === 302) {
      expect(res.headers.get("location") ?? "", path).toContain(".cloudflareaccess.com/");
    }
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
