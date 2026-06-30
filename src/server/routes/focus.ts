import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { requireAuth } from "../middleware";
import { cleanText } from "../security";
import { incrementDailyStats, normalizeEpochSeconds } from "../stats-aggregate";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
app.use("*", requireAuth);

app.post("/start", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const text = cleanText(body.taskLabel ?? body.intent ?? body.text, 180);
  const id = typeof body.id === "string" && body.id ? body.id : crypto.randomUUID();
  const sessionId = typeof body.sessionId === "string" && body.sessionId ? body.sessionId : null;
  if (!text) return c.json({ error: "missing_intention" }, 400);
  await c.env.DB.prepare(
    `INSERT OR REPLACE INTO focus_intentions (id, user_id, session_id, text, created_at)
     VALUES (?1, ?2, ?3, ?4, unixepoch())`
  ).bind(id, userId, sessionId, text).run();
  return c.json({ id, sessionId, text }, 201);
});

app.post("/complete", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const id = typeof body.id === "string" && body.id ? body.id : crypto.randomUUID();
  const startedAt = normalizeEpochSeconds(body.startedAt);
  const completedAt = body.completedAt == null ? Math.floor(Date.now() / 1000) : normalizeEpochSeconds(body.completedAt);
  const durationMinutes = Math.max(1, Math.min(240, Math.round(Number(body.durationMinutes ?? 25))));
  const taskLabel = cleanText(body.taskLabel, 180) || null;
  const tz = Number(body.tzOffsetMinutes ?? 0);

  if (!Number.isFinite(startedAt) || !Number.isFinite(completedAt)) {
    return c.json({ error: "bad_time" }, 400);
  }

  const inserted = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO sessions
       (id, user_id, started_at, completed_at, duration_minutes, type, task_label)
     VALUES (?1, ?2, ?3, ?4, ?5, 'focus', ?6)`
  ).bind(id, userId, startedAt, completedAt, durationMinutes, taskLabel).run();

  if ((inserted.meta.changes ?? 0) > 0) {
    await incrementDailyStats(c.env, userId, startedAt, durationMinutes, Number.isFinite(tz) ? tz : 0);
  }

  if (taskLabel) {
    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO focus_intentions (id, user_id, session_id, text, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5)`
    ).bind(crypto.randomUUID(), userId, id, taskLabel, startedAt).run();
  }

  return c.json({ ok: true, id, counted: (inserted.meta.changes ?? 0) > 0 }, 201);
});

app.get("/intentions", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, session_id AS sessionId, text, created_at AS createdAt
       FROM focus_intentions
      WHERE user_id = ?1
      ORDER BY created_at DESC
      LIMIT 20`
  ).bind(c.get("userId")).all();
  return c.json({ results });
});

export default app;
