// routes/sessions.ts · record completed Pomodoro sessions
import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { requireAuth } from "../middleware";
import type { SessionRow } from "../db";
import { incrementDailyStats } from "../stats-aggregate";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
app.use("*", requireAuth);

function toEpochSeconds(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  return n > 1000000000000 ? Math.floor(n / 1000) : Math.floor(n);
}

app.post("/", async (c) => {
  const uid = c.get("userId");
  const b = await c.req.json().catch(() => ({} as any));
  const id = typeof b.id === "string" && b.id.length ? b.id : crypto.randomUUID();
  const startedAt = toEpochSeconds(b.startedAt);
  const completedAt = b.completedAt == null ? null : toEpochSeconds(b.completedAt);
  const durationMinutes = Number(b.durationMinutes);
  const type = b.type;
  const taskLabel = typeof b.taskLabel === "string" ? b.taskLabel : null;
  const tzOffsetMinutes = Number(b.tzOffsetMinutes ?? 0);

  if (!Number.isFinite(startedAt) || (completedAt != null && !Number.isFinite(completedAt)) || !Number.isFinite(durationMinutes)) {
    return c.json({ error: "bad startedAt / durationMinutes" }, 400);
  }
  if (type !== "focus" && type !== "short_break" && type !== "long_break") {
    return c.json({ error: "bad type" }, 400);
  }

  // INSERT OR IGNORE → idempotent on (id) so offline retries don't double-count.
  const existing = await c.env.DB.prepare(`SELECT id FROM sessions WHERE id = ?1`).bind(id).first();
  await c.env.DB.prepare(
    `INSERT OR IGNORE INTO sessions
       (id, user_id, started_at, completed_at, duration_minutes, type, task_label)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
  ).bind(id, uid, startedAt, completedAt, durationMinutes, type, taskLabel).run();
  if (!existing && type === "focus") {
    await incrementDailyStats(c.env, uid, startedAt, durationMinutes, Number.isFinite(tzOffsetMinutes) ? tzOffsetMinutes : 0);
  }

  return c.json({ ok: true, id }, 201);
});

app.get("/", async (c) => {
  const uid = c.get("userId");
  const limit = Math.min(500, Math.max(1, Number(c.req.query("limit") ?? 100)));
  const since = Number(c.req.query("since") ?? 0);
  const { results } = await c.env.DB.prepare(
    `SELECT id, started_at, completed_at, duration_minutes, type, task_label
       FROM sessions
      WHERE user_id = ?1 AND started_at >= ?2
      ORDER BY started_at DESC
      LIMIT ?3`
  ).bind(uid, since, limit).all<SessionRow>();
  return c.json({ results });
});

export default app;
