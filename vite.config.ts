import preact from "@preact/preset-vite";
import { VitePWA } from "vite-plugin-pwa";
import { viteSingleFile } from "vite-plugin-singlefile";
import { defineConfig } from "vitest/config";
import { sharePages } from "./scripts/share-pages.ts";

// The page itself is one self-contained index.html (scripts, styles, fonts and data inlined).
// Next to it sit only what a browser needs to install the guide as an app: the manifest, the
// icons and the service worker that keeps it working with no signal.
export default defineConfig({
  base: "./",
  plugins: [
    sharePages(),
    preact(),
    viteSingleFile(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/*.png"],
      manifest: {
        id: "./",
        name: "Tascas do Norte",
        short_name: "Tascas",
        description:
          "Guia de tascas, adegas e casas de bairro de Coimbra para cima: mapa, rotas, almoço a caminho para passeios de moto.",
        lang: "pt-PT",
        dir: "ltr",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "any",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        categories: ["food", "travel", "navigation"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
        shortcuts: [
          { name: "Almoço a caminho (moto)", short_name: "Moto", url: "./#/moto" },
          { name: "Rotas", url: "./#/rotas" },
          { name: "Guardados", url: "./#/guardados" },
        ],
      },
      workbox: {
        // The icons and the manifest are added by the plugin itself (includeAssets, manifest).
        globPatterns: ["**/*.html"],
        // The tiny share pages (casa/, rotas/, moto/) are door mats for link-preview crawlers:
        // they redirect into index.html, which the visitor then caches. Precaching them too
        // would only grow the install for nothing, so the service worker ignores them.
        globIgnores: ["casa/**", "rotas/**", "moto/**"],
        // And it must not answer for them either: a returning visitor who taps a shared link
        // has to reach the door mat itself, which forwards to the right house. Without this the
        // offline fallback would hand over index.html at the door mat's address, with no house.
        navigateFallbackDenylist: [/\/(?:casa|rotas|moto)\//],
        // index.html carries the whole guide, fonts included.
        maximumFileSizeToCacheInBytes: 6_000_000,
        // The single-file build has no hashed asset folder, and the plugin's default then treats
        // every file as already versioned by its name: index.html would never be refreshed.
        // This pattern matches nothing, so each file is versioned by its content.
        dontCacheBustURLsMatching: /a^/,
        cleanupOutdatedCaches: true,
        // Take over the page that installed it, so map tiles are stored from the first visit.
        clientsClaim: true,
        runtimeCaching: [
          {
            // Map styles change rarely; show the stored copy and refresh it in the background.
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/styles\//,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "map-styles" },
          },
          {
            // Tiles, fonts and icons of the map: whatever was seen once stays available offline.
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/(?!styles\/)/,
            handler: "CacheFirst",
            options: {
              cacheName: "map-tiles",
              expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 45 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    target: "es2022",
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 2000,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // These need a running PostgreSQL: `pnpm test:db`.
    exclude: ["tests/integration/**", "node_modules/**"],
  },
});
