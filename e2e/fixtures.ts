import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

// Previews use a dedicated, preview-only Access service token. Production's token
// (CF_ACCESS_CLIENT_ID/SECRET) is never read here, so it can't be used by mistake.
const { PREVIEW_URL, PREVIEW_ACCESS_CLIENT_ID, PREVIEW_ACCESS_CLIENT_SECRET } = process.env;

/** The config's baseURL: the app, and the only origin that gets the Access headers. */
function appURL(baseURL: string | undefined): string {
  if (!baseURL) throw new Error("e2e needs a baseURL (playwright.config.ts).");
  return baseURL;
}

/** The only other host a screen loads from: the game's card pictures (006 FR-005). */
const PICTURES = "https://api-assets.clashroyale.com/**";
/** A blank picture of the real ones' size. */
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="285" height="420"><rect width="285" height="420" fill="#888"/></svg>`;

/**
 * Every request to the app is signed in, and only requests to the app. Against a preview, it
 * carries an Access service token, which Cloudflare Access exchanges for the JWT the Worker checks.
 * Locally, it carries a JWT from the local Access stand-in, as Access would add it. The headers are
 * added per request for the app's origin only, so a third-party resource or a redirect elsewhere
 * never receives them.
 */
export const test = base.extend<{ accessHeaders: Record<string, string> }>({
  accessHeaders: async ({}, use) => {
    if (PREVIEW_URL) {
      if (!PREVIEW_ACCESS_CLIENT_ID || !PREVIEW_ACCESS_CLIENT_SECRET) {
        throw new Error(
          "PREVIEW_URL is set but PREVIEW_ACCESS_CLIENT_ID/SECRET (the preview-only token) are not.",
        );
      }
      await use({
        "CF-Access-Client-Id": PREVIEW_ACCESS_CLIENT_ID,
        "CF-Access-Client-Secret": PREVIEW_ACCESS_CLIENT_SECRET,
      });
      return;
    }
    // Plain HTTP to the local Access stand-in on this machine (dev and e2e only), never a network call.
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
    const res = await fetch("http://127.0.0.1:8788/token");
    await use({ "Cf-Access-Jwt-Assertion": await res.text() });
  },

  context: async ({ context, baseURL, accessHeaders }, use) => {
    const origin = new URL(appURL(baseURL)).origin;
    await context.route(
      (url) => url.origin === origin,
      (route) => route.continue({ headers: { ...route.request().headers(), ...accessHeaders } }),
    );
    // Never the real host, whatever is stored.
    await context.route(PICTURES, (route) =>
      route.fulfill({ contentType: "image/svg+xml", body: PICTURE }),
    );
    await use(context);
  },

  // API requests: tests pass paths on the app, resolved against baseURL. No redirects are
  // followed, so the headers never follow a redirect to another origin.
  request: async ({ playwright, baseURL, accessHeaders }, use) => {
    const request = await playwright.request.newContext({
      baseURL: appURL(baseURL),
      extraHTTPHeaders: accessHeaders,
      maxRedirects: 0,
    });
    await use(request);
    await request.dispose();
  },
});
