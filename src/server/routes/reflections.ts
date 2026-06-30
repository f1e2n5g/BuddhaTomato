import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { requireAuth } from "../middleware";
import { cleanText } from "../security";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
app.use("*", requireAuth);

app.post("/", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const id = typeof body.id === "string" && body.id ? body.id : crypto.randomUUID();
  const sessionId = typeof body.sessionId === "string" && body.sessionId ? body.sessionId : null;
  const mood = cleanText(body.mood, 40) || null;
  const obstacle = cleanText(body.obstacle, 240) || null;
  const nextStep = cleanText(body.nextStep, 240) || null;
  if (!mood && !obstacle && !nextStep) return c.json({ error: "empty_reflection" }, 400);
  await c.env.DB.prepare(
    `INSERT OR REPLACE INTO focus_reflections
       (id, user_id, session_id, mood, obstacle, next_step, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, unixepoch())`
  ).bind(id, userId, sessionId, mood, obstacle, nextStep).run();
  return c.json({ id, sessionId, mood, obstacle, nextStep }, 201);
});

app.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, session_id AS sessionId, mood, obstacle, next_step AS nextStep, created_at AS createdAt
       FROM focus_reflections
      WHERE user_id = ?1
      ORDER BY created_at DESC
      LIMIT 30`
  ).bind(c.get("userId")).all();
  return c.json({ results });
});

export default app;

