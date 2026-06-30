import type { Bindings } from "./bindings";

export function normalizeEpochSeconds(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  return n > 1000000000000 ? Math.floor(n / 1000) : Math.floor(n);
}

export function dayKey(epochSeconds: number, tzOffsetMinutes = 0): string {
  const d = new Date((normalizeEpochSeconds(epochSeconds) + tzOffsetMinutes * 60) * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function incrementDailyStats(env: Bindings, userId: string, startedAt: number, durationMinutes: number, tzOffsetMinutes = 0): Promise<void> {
  const day = dayKey(startedAt, tzOffsetMinutes);
  await env.DB.prepare(
    `INSERT INTO daily_stats (user_id, day, focus_minutes, merit, updated_at)
     VALUES (?1, ?2, ?3, 1, unixepoch())
     ON CONFLICT(user_id, day) DO UPDATE SET
       focus_minutes = focus_minutes + excluded.focus_minutes,
       merit = merit + 1,
       updated_at = unixepoch()`
  ).bind(userId, day, Math.max(0, Math.round(durationMinutes))).run();
}

export interface SummaryStats {
  todayMerit: number;
  totalMerit: number;
  streakDays: number;
  todayFocusMin: number;
  week: { dow: string; min: number; key: string }[];
}

export async function getSummaryStats(env: Bindings, userId: string, tzOffsetMinutes: number): Promise<SummaryStats> {
  const today = dayKey(Math.floor(Date.now() / 1000), tzOffsetMinutes);
  const total = await env.DB.prepare(
    `SELECT COALESCE(SUM(merit), 0) AS merit, COALESCE(SUM(focus_minutes), 0) AS focus
       FROM daily_stats WHERE user_id = ?1`
  ).bind(userId).first<{ merit: number; focus: number }>();
  const todayRow = await env.DB.prepare(
    `SELECT merit, focus_minutes FROM daily_stats WHERE user_id = ?1 AND day = ?2`
  ).bind(userId, today).first<{ merit: number; focus_minutes: number }>();

  const { results } = await env.DB.prepare(
    `SELECT day, merit, focus_minutes FROM daily_stats
      WHERE user_id = ?1
      ORDER BY day DESC
      LIMIT 400`
  ).bind(userId).all<{ day: string; merit: number; focus_minutes: number }>();
  const map = new Map(results.map((r) => [r.day, r]));

  let streak = 0;
  const cursor = new Date(Date.now() + tzOffsetMinutes * 60 * 1000);
  while (true) {
    const k = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-${String(cursor.getUTCDate()).padStart(2, "0")}`;
    const row = map.get(k);
    if (!row || row.merit <= 0) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const dowLabels = "日一二三四五六";
  const week: SummaryStats["week"] = [];
  const w = new Date(Date.now() + tzOffsetMinutes * 60 * 1000);
  w.setUTCDate(w.getUTCDate() - 6);
  for (let i = 0; i < 7; i++) {
    const k = `${w.getUTCFullYear()}-${String(w.getUTCMonth() + 1).padStart(2, "0")}-${String(w.getUTCDate()).padStart(2, "0")}`;
    week.push({ dow: dowLabels[w.getUTCDay()], min: map.get(k)?.focus_minutes ?? 0, key: k });
    w.setUTCDate(w.getUTCDate() + 1);
  }

  return {
    todayMerit: todayRow?.merit ?? 0,
    totalMerit: total?.merit ?? 0,
    streakDays: streak,
    todayFocusMin: todayRow?.focus_minutes ?? 0,
    week,
  };
}
