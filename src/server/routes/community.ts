import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { readSessionUser, requireAdmin } from "../middleware";
import { cleanText } from "../security";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.get("/prayers", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, display_name AS displayName, content, created_at AS createdAt
       FROM public_prayers
      WHERE status = 'approved'
      ORDER BY created_at DESC
      LIMIT 40`
  ).all();
  return c.json({ prayers: results });
});

app.post("/prayers", async (c) => {
  const user = await readSessionUser(c);
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const content = cleanText(body.content, 160);
  const displayName = cleanText(body.displayName, 20) || "匿名行者";
  if (content.length < 4) return c.json({ error: "prayer_too_short" }, 400);
  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO public_prayers (id, user_id, display_name, content, status)
     VALUES (?1, ?2, ?3, ?4, 'pending')`
  ).bind(id, user?.userId ?? null, displayName, content).run();
  return c.json({ id, status: "pending" }, 201);
});

app.post("/prayers/:id/report", async (c) => {
  await c.env.DB.prepare(
    `UPDATE public_prayers
        SET report_count = report_count + 1,
            status = CASE WHEN report_count + 1 >= 3 THEN 'reported' ELSE status END
      WHERE id = ?1`
  ).bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

app.get("/admin/prayers", requireAdmin, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, display_name AS displayName, content, status, report_count AS reportCount, created_at AS createdAt
       FROM public_prayers
      ORDER BY created_at DESC
      LIMIT 100`
  ).all();
  return c.json({ prayers: results });
});

app.patch("/admin/prayers/:id", requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const status = String(body.status ?? "");
  if (!["pending", "approved", "rejected", "reported"].includes(status)) {
    return c.json({ error: "bad_status" }, 400);
  }
  await c.env.DB.prepare(
    `UPDATE public_prayers SET status = ?1, reviewed_at = unixepoch(), reviewed_by = ?2 WHERE id = ?3`
  ).bind(status, c.get("userId"), c.req.param("id")).run();
  return c.json({ ok: true });
});

export default app;

