// scripts/generate-pwa-icons.mjs
// Reads public/icon-source.svg and renders the PWA PNG icons + favicon.svg.
// Usage: npm run icons:generate
//
// We use @resvg/resvg-js (Rust resvg compiled to napi) — tiny, no native
// build of libvips required, works on Windows/Linux/macOS.

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");

const SRC = path.join(PUBLIC, "icon-source.svg");
const TARGETS = [
  { file: "favicon.svg", w: 64, h: 64, format: "svg" },     // Vite public
  { file: "pwa-192x192.png", w: 192, h: 192, format: "png" },
  { file: "pwa-512x512.png", w: 512, h: 512, format: "png" },
  { file: "apple-touch-icon.png", w: 180, h: 180, format: "png" },
];

const svgRaw = await fs.readFile(SRC, "utf8");

// Re-embed in a sized svg wrapper so the renderer keeps a square viewBox.
function sizedSvg(w, h) {
  return svgRaw.replace(
    /<svg[^>]*viewBox="([^"]+)"[^>]*>/,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="$1" width="${w}" height="${h}">`,
  );
}

for (const t of TARGETS) {
  if (t.format === "svg") {
    // Just normalize favicon to a 64x64 SVG (no resvg needed).
    const small = sizedSvg(t.w, t.h);
    await fs.writeFile(path.join(PUBLIC, t.file), small, "utf8");
    console.log(`✓ ${t.file} (svg ${t.w}×${t.h})`);
    continue;
  }
  const resvg = new Resvg(sizedSvg(t.w, t.h), {
    background: "rgba(246, 241, 231, 0)", // transparent for maskable
    fitTo: { mode: "width", value: t.w },
    font: { loadSystemFonts: true, defaultFontFamily: "Noto Serif TC" },
  });
  const png = resvg.render().asPng();
  await fs.writeFile(path.join(PUBLIC, t.file), png);
  console.log(`✓ ${t.file} (${t.w}×${t.h}, ${(png.length / 1024).toFixed(1)} KB)`);
}

console.log("\nDone. PWA icons written to public/.");
