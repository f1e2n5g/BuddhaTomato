// src/client/globals.d.ts — global window.* declarations shared across the SPA.
// Imported once via the triple-slash reference in tsconfig.client.json? No —
// each module re-declares `declare global` for its own slot. This file
// exists to be referenced by IDEs and to document what's hung on window.

import type { ServerUser, UserSettings } from "./types";

export {};

declare global {
  interface Window {
    // app module
    ZenApp: {
      applyTweaks: (t: UserSettings) => void;
      init: () => void;
      pushSettings: (patch: Partial<UserSettings>) => Promise<unknown>;
      get user(): ServerUser | null;
    };
    // api module
    ZenAPI: {
      get: <T = unknown>(path: string) => Promise<T>;
      post: <T = unknown>(path: string, body?: unknown) => Promise<T>;
      put: <T = unknown>(path: string, body?: unknown) => Promise<T>;
      delete: <T = unknown>(path: string) => Promise<T>;
      upload: <T = unknown>(path: string, formData: FormData) => Promise<T>;
    };
    // audio module
    ZenAudio: {
      readonly tracks: ReadonlyArray<{ id: string; name: string; category: "focus" | "break"; source: "synth" | "r2" }>;
      sfx: { woodfish: () => void; bowl: () => void };
      setRemoteCatalog: (serverTracks: unknown) => void;
      play: (trackId: string) => string | null;
      stop: () => void;
      isPlaying: () => boolean;
      currentId: () => string | null;
      setVolume: (v: number) => void;
      getVolume: () => number;
    };
    // buddha module
    Buddha: {
      css: string;
      styles: ReadonlyArray<{ id: string; name: string; render: () => string }>;
      svg: (id: string) => string;
      woodfishSVG: () => string;
      inject: () => void;
    };
    // notify module
    ZenNotify: {
      notifyStatus: () => "unsupported" | "default" | "granted" | "denied";
      requestPermission: () => Promise<"unsupported" | "default" | "granted" | "denied">;
      show: (opts: { title: string; body?: string; tag?: string; icon?: string; focusOnClick?: boolean }) => Notification | null;
    };
    // wakelock module
    ZenWake: {
      setEnabled: (enable: boolean) => Promise<void>;
      isEnabled: () => boolean;
      isSupported: () => boolean;
    };
    // install-prompt module
    __btInstallAvailable?: boolean;
    __btInstallPrompt?: () => Promise<void>;
    // current settings cache (kept in sync by main.ts from localStorage)
    __btUserSettings?: UserSettings;
    // SW control
    __btSW?: { update: (reload?: boolean) => Promise<void> };
  }
}
