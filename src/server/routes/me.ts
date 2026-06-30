// routes/me.ts · current user introspection (anon ok)
import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { readSessionUser } from "../middleware";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.get("/", async (c) => {
  const u = await readSessionUser(c);
  if (!u) return c.json({ user: null }, 200);
  const row = await c.env.DB.prepare(`SELECT id, email, is_admin FROM users WHERE id = ?1`)
    .bind(u.userId).first<{ id: string; email: string; is_admin: number }>();
  if (!row) return c.json({ user: null }, 200);
  return c.json({ user: { id: row.id, email: row.email, isAdmin: !!row.is_admin } });
});

export default app;
