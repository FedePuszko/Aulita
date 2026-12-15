import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Aulita", short_name: "Aulita", description: "Seguimiento de tu ruta de aprendizaje",
        lang: "es-AR", start_url: "/", display: "standalone",
        background_color: "#FFF3EA", theme_color: "#8B6FD6",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      // Nunca se guardan en caché las respuestas de la API: son datos de menores.
      workbox: { importScripts: ["push-sw.js"], navigateFallbackDenylist: [/^\/functions/, /^\/rest/, /^\/auth/, /^\/storage/] },
    }),
  ],
  server: { fs: { allow: [".."] } },
  test: { environment: "jsdom" },
});
