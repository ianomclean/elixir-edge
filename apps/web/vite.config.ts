import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

// Name and manifest must never contain "Clash", "Royale" or "Supercell" (ADR-0003).
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Elixir Edge",
        short_name: "Elixir Edge",
        description: "A private companion app for your games and your clan.",
        theme_color: "#2b1055",
        background_color: "#2b1055",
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
  // `pnpm dev`: the Vite dev server proxies the API to `wrangler dev`.
  server: { proxy: { "/api": "http://localhost:8787" } },
  test: { environment: "jsdom" },
});
