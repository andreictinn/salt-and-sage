import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

declare const process: { env: Record<string, string | undefined> };
const basePath = process.env.VITE_BASE_PATH ?? "/";

export default defineConfig(({ mode }) => {
  const isCapacitor = mode === "capacitor" || process.env.CAPACITOR_BUILD === "1";
  return {
    base: isCapacitor ? "/" : basePath,
    plugins: [
      react(),
      tailwindcss(),
      ...(!isCapacitor
        ? [
            VitePWA({
              registerType: "autoUpdate",
              includeAssets: ["icon.svg", "icon-192.png", "icon-512.png"],
              manifest: {
                name: "Salt & Sage",
                short_name: "Salt & Sage",
                description:
                  "Taste-learning meal prep, Split-Pan omnivore + vegan kitchen studio & offline UK supermarket companion",
                theme_color: "#276749",
                background_color: "#fbf6f0",
                display: "standalone",
                orientation: "any",
                scope: basePath,
                start_url: basePath,
                icons: [
                  {
                    src: `${basePath}icon-192.png`,
                    sizes: "192x192",
                    type: "image/png",
                    purpose: "any",
                  },
                  {
                    src: `${basePath}icon-512.png`,
                    sizes: "512x512",
                    type: "image/png",
                    purpose: "any",
                  },
                  {
                    src: `${basePath}icon-512.png`,
                    sizes: "512x512",
                    type: "image/png",
                    purpose: "maskable",
                  },
                  {
                    src: `${basePath}icon.svg`,
                    sizes: "any",
                    type: "image/svg+xml",
                    purpose: "any",
                  },
                ],
                share_target: {
                  action: `${basePath}?share=1`,
                  method: "GET",
                  params: {
                    title: "title",
                    text: "text",
                    url: "url",
                  },
                },
              },
              workbox: {
                cleanupOutdatedCaches: true,
                globPatterns: ["**/*.{js,css,html,svg,png,json}"],
                runtimeCaching: [
                  {
                    urlPattern: ({ url }) => url.pathname.includes("/api/"),
                    handler: "NetworkFirst",
                    options: {
                      cacheName: "salt-sage-api-v1",
                      networkTimeoutSeconds: 2,
                      expiration: {
                        maxEntries: 32,
                        maxAgeSeconds: 60 * 60 * 24 * 7,
                      },
                    },
                  },
                ],
              },
            }),
          ]
        : []),
    ],
  };
});
