import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

let devToken = "";
async function refreshDevToken(): Promise<void> {
  try {
    // Plain HTTP to the local Access stand-in on this machine (dev and e2e only), never a network call.
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
    devToken = await (await fetch("http://127.0.0.1:8788/token")).text();
  } catch {
    // The stand-in isn't up yet; requests go without a token (and get 403) until it is.
  }
}

// Name and manifest must never contain "Clash", "Royale" or "Supercell" (ADR-0003).
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      // The manifest sits behind Cloudflare Access, so its fetch must send the Access cookie.
      useCredentials: true,
      manifest: {
        name: "Elixir Edge",
        short_name: "Elixir Edge",
        description: "A private companion app for your games and your clan.",
        theme_color: "#0b1530",
        background_color: "#0b1530",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      // API responses are private and live: never cache them in the service worker.
      workbox: { navigateFallbackDenylist: [/^\/api\//] },
    }),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // `pnpm dev`: the Vite dev server proxies the API to `wrangler dev`, adding a token from the
  // local Access stand-in (apps/api/scripts/local-access.ts) as Cloudflare Access would.
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        configure: (proxy) => {
          void refreshDevToken();
          proxy.on("proxyReq", (proxyReq) => {
            if (devToken) proxyReq.setHeader("Cf-Access-Jwt-Assertion", devToken);
            else void refreshDevToken();
          });
        },
      },
    },
  },
  // css: theme.test.ts reads index.css as text; without this Vitest gives it an empty file.
  test: { environment: "jsdom", css: true },
});
