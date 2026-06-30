// routes/stats.ts · aggregate-backed merit / focus minutes / streak
import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { requireAuth } from "../middleware";
import { getSummaryStats } from "../stats-aggregate";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
app.use("*", requireAuth);

app.get("/", async (c) => {
  const tz = Number(c.req.query("tz") ?? 0);
  return c.json(await getSummaryStats(c.env, c.get("userId"), Number.isFinite(tz) ? tz : 0));
});

app.get("/summary", async (c) => {
  const tz = Number(c.req.query("tz") ?? 0);
  return c.json(await getSummaryStats(c.env, c.get("userId"), Number.isFinite(tz) ? tz : 0));
});

app.get("/calendar", async (c) => {
  const days = Math.min(370, Math.max(7, Number(c.req.query("days") ?? 365)));
  const { results } = await c.env.DB.prepare(
    `SELECT day, focus_minutes AS focusMin, merit
       FROM daily_stats
      WHERE user_id = ?1
      ORDER BY day DESC
      LIMIT ?2`
  ).bind(c.get("userId"), days).all();
  return c.json({ days: results.reverse() });
});

export default app;
