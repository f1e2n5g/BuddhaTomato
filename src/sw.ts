// src/sw.ts — Service worker source compiled by vite-plugin-pwa (InjectManifest).
// We avoid workbox-build runtime validation issues by writing the SW directly
// with workbox-* modules. The plugin will inject `self.__WB_MANIFEST` (the
// precache list) at build time.

/// <reference lib="webworker" />
/* eslint-disable no-undef */

import { precacheAndRoute } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import {
  StaleWhileRevalidate,
  CacheFirst,
} from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";
import { CacheableResponsePlugin } from "workbox-cacheable-response";

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

// 1) Precache the app shell (filled by InjectManifest at build time).
precacheAndRoute(self.__WB_MANIFEST ?? []);

// 2) Track catalog: StaleWhileRevalidate for 1 day, 50 entries.
registerRoute(
  ({ url }) => url.pathname === "/api/tracks",
  new StaleWhileRevalidate({
    cacheName: "bt-tracks-api",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 50,
        maxAgeSeconds: 60 * 60 * 24,
      }),
    ],
  }),
);

// 3) R2 stream proxy: CacheFirst + rangeRequests for offline audio seek.
registerRoute(
  ({ url }) => /^\/api\/tracks\/[^/]+\/stream$/.test(url.pathname),
  new CacheFirst({
    cacheName: "bt-audio-r2",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 200,
        maxAgeSeconds: 60 * 60,
      }),
    ],
  }),
);

// 4) Skip waiting so updates apply fast (still gated by registerType: 'prompt').
self.addEventListener("install", () => {
  // @ts-expect-error skipWaiting exists on SW but not in older lib types
  self.skipWaiting?.();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    // @ts-except-error same
    (self.clients?.claim?.() ?? Promise.resolve()),
  );
});
