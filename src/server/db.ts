// db.ts · row type definitions + small query helpers
export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  is_admin: number;
  created_at: number;
}

export interface SettingsRow {
  user_id: string;
  work_minutes: number;
  short_break_minutes: number;
  long_break_minutes: number;
  long_break_interval: number;
  sound_on: number;
  dark: number;
  buddha_style: string;
  cinnabar: string;
  matcha: string;
  gold: string;
  font: string;
  anim_intensity: number;
  quotes_on: number;
  updated_at: number;
}

export interface SessionRow {
  id: string;
  user_id: string;
  started_at: number;
  completed_at: number | null;
  duration_minutes: number;
  type: "focus" | "short_break" | "long_break";
  task_label: string | null;
}

export interface TrackRow {
  id: string;
  title: string;
  category: "focus" | "break";
  duration_seconds: number | null;
  r2_key: string;
  content_type: string;
  uploaded_by: string | null;
  is_published: number;
  source_prompt: string | null;
  created_at: number;
}

export const DEFAULT_SETTINGS: Omit<SettingsRow, "user_id" | "updated_at"> = {
  work_minutes: 25,
  short_break_minutes: 5,
  long_break_minutes: 15,
  long_break_interval: 4,
  sound_on: 1,
  dark: 0,
  buddha_style: "ink",
  cinnabar: "#B3402A",
  matcha: "#7A8B6F",
  gold: "#C9A227",
  font: "Noto Serif TC",
  anim_intensity: 100,
  quotes_on: 1,
};
