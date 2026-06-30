import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { readSessionUser } from "../middleware";
import { cleanText } from "../security";
import { getSummaryStats } from "../stats-aggregate";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&apos;" }[ch] ?? ch));
}

app.post("/", async (c) => {
  const user = await readSessionUser(c);
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const tz = Number(body.tzOffsetMinutes ?? 0);
  const quote = cleanText(body.quote, 80) || "一念專注，功德圓滿";
  const stats = user ? await getSummaryStats(c.env, user.userId, Number.isFinite(tz) ? tz : 0) : {
    todayMerit: Number(body.todayMerit ?? 0),
    totalMerit: Number(body.totalMerit ?? 0),
    streakDays: Number(body.streakDays ?? 0),
    todayFocusMin: Number(body.todayFocusMin ?? 0),
    week: [],
  };
  const id = crypto.randomUUID();
  const payload = { quote, stats };
  if (user) {
    await c.env.DB.prepare(
      `INSERT INTO share_cards (id, user_id, payload_json, is_public) VALUES (?1, ?2, ?3, 0)`
    ).bind(id, user.userId, JSON.stringify(payload)).run();
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#15130f"/>
  <circle cx="206" cy="315" r="154" fill="none" stroke="#c9472e" stroke-width="16"/>
  <circle cx="206" cy="315" r="96" fill="#c9472e"/>
  <text x="206" y="335" text-anchor="middle" font-family="serif" font-size="82" fill="#f6efe3">佛</text>
  <text x="420" y="170" font-family="serif" font-size="54" fill="#f6efe3">佛系番茄鐘</text>
  <text x="420" y="250" font-family="serif" font-size="40" fill="#f6efe3">${escapeXml(quote)}</text>
  <text x="420" y="350" font-family="sans-serif" font-size="30" fill="#cbbda4">今日功德 ${stats.todayMerit} · 累積功德 ${stats.totalMerit} · 連續 ${stats.streakDays} 天</text>
  <text x="420" y="408" font-family="sans-serif" font-size="30" fill="#cbbda4">今日專注 ${stats.todayFocusMin} 分鐘</text>
  <text x="420" y="500" font-family="sans-serif" font-size="22" fill="#8f826f">BUDDHATOMATO · AI 禪修伴侶</text>
</svg>`;
  return c.json({ id, svg, payload });
});

export default app;
