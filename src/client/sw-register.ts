// src/client/sw-register.ts — register the Workbox-generated service worker
// produced by vite-plugin-pwa. Surfaces "new version" and "offline ready"
// toasts via custom events that app.ts already listens for.

interface RegisterSWOptions {
  immediate?: boolean;
  onNeedRefresh?: () => void;
  onOfflineReady?: () => void;
}

export function registerServiceWorker(opts: RegisterSWOptions = {}): {
  update: (reload?: boolean) => Promise<void>;
} {
  // vite-plugin-pwa injects /sw.js (or /registerSW.js) and the virtual module
  // `virtual:pwa-register`. We import lazily because the virtual module
  // doesn't exist in dev.
  let updateFn: ((reload?: boolean) => Promise<void>) | null = null;
  let cancelled = false;

  (async () => {
    if (import.meta.env.DEV) return; // dev SW can be enabled via devOptions
    try {
      const mod = await import("virtual:pwa-register");
      if (cancelled) return;
      const update = mod.registerSW({
        immediate: opts.immediate ?? true,
        onNeedRefresh() { opts.onNeedRefresh?.(); },
        onOfflineReady() { opts.onOfflineReady?.(); },
        onRegisterError(err) { console.warn("[SW] register error", err); },
      });
      updateFn = update;
    } catch (e) {
      // Virtual module missing → SW disabled in this build. Fine.
      if (import.meta.env.PROD) console.warn("[SW] not available", e);
    }
  })();

  return {
    update: async (reload) => {
      if (updateFn) await updateFn(reload);
    },
  };
}
