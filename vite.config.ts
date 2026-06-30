import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { VitePWA } from "vite-plugin-pwa";
import { resolve } from "node:path";

// Vite + Cloudflare Workers + PWA — single config.
// - `cloudflare()` runs the Worker in workerd during `vite dev`/`vite preview` so
//   it matches production exactly (D1/R2/Assets bindings come from wrangler.jsonc).
// - `VitePWA` injects the service worker and Web App Manifest into the bundle.
//   We use `prompt` so an update never auto-reloads a running Pomodoro session.
export default defineConfig({
  plugins: [
    cloudflare(),
    VitePWA({
      registerType: "prompt",
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      injectRegister: false, // we register manually from main.ts so we can show toasts
      injectManifest: {
        // Vite assets in the precache list will be served CacheFirst.
        globPatterns: ["**/*.{js,css,html,svg,png,ico,webp,woff2}"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      injectManifestInputs: ["./src/sw.ts"],
      devOptions: { enabled: false },
      includeAssets: [
        "favicon.svg",
        "pwa-192x192.png",
        "pwa-512x512.png",
        "apple-touch-icon.png",
      ],
      manifest: {
        name: "佛系番茄鐘 · BuddhaTomato",
        short_name: "BuddhaTomato",
        description: "Q 版佛像 × 禪意番茄鐘 × 一呼一吸 · 自在當下",
        lang: "zh-Hant",
        theme_color: "#B3402A",
        background_color: "#F6F1E7",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          {
            src: "pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
    }),
  ],
  build: {
    outDir: "dist/client",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: true,
    rollupOptions: {
      output: {
        // Rolldown 1.0 (under Vite 8) requires manualChunks as a function.
        // Split audio synth out of the main bundle — only loaded when the user
        // actually starts playback. Saves ~12kB on the cold path.
        manualChunks(id) {
          if (id.includes("/src/client/audio.ts")) return "audio";
        },
      },
    },
  },
  environments: {
    client: {
      build: {
        rollupOptions: {
          input: {
            main: resolve(__dirname, "index.html"),
            admin: resolve(__dirname, "admin.html"),
          },
        },
      },
    },
  },
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
});
