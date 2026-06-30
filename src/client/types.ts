// src/client/types.ts — shared frontend types
// These mirror the server's `src/server/db.ts` row shapes (camelCased for the
// client) and the API contract for /api/* endpoints.

export type Mode = "focus" | "short_break" | "long_break";

export type BuddhaStyle = "ink" | "sticker" | "papercut";

export interface ServerUser {
  id: string;
  email: string;
  isAdmin: boolean;
}

export interface UserSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  soundOn: boolean;
  dark: boolean;
  buddhaStyle: BuddhaStyle;
  cinnabar: string;
  matcha: string;
  gold: string;
  font: string;
  animIntensity: number;
  quotesOn: boolean;
  // Local-only additions
  notifyOnComplete: boolean;
  keepAwake: boolean;
}

export interface SessionRecord {
  id: string;
  startedAt: number;
  completedAt: number | null;
  durationMinutes: number;
  type: Mode;
  taskLabel: string | null;
}

export type TrackSource = "synth" | "r2";

export interface Track {
  id: string;
  name: string;
  category: "focus" | "break";
  source: TrackSource;
  synthKey?: string | null;
  streamUrl?: string | null;
  durationSeconds?: number | null;
}

export interface StatsWeekDay {
  dow: string;
  min: number;
  key: string;
}

export interface ServerStats {
  todayMerit: number;
  totalMerit: number;
  streakDays: number;
  todayFocusMin: number;
  week: StatsWeekDay[];
}

export interface PendingSession {
  id: string;
  startedAt: number;
  completedAt: number;
  durationMinutes: number;
  type: Mode;
  taskLabel?: string | null;
  tzOffsetMinutes?: number;
}
