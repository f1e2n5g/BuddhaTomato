// middleware.ts · Hono middleware for auth/admin gates
import type { MiddlewareHandler } from "hono";
import type { Bindings, Variables } from "./bindings";
import { hashRawToken, parseCookieHeader } from "./auth";

type Env = { Bindings: Bindings; Variables: Variables };

/** Read session cookie → resolve user_id. Touches user_tokens.last_used_at. */
export async function readSessionUser(c: { env: Bindings; req: { header(name: string): string | undefined } }): Promise<{ userId: string; isAdmin: boolean } | null> {
  const cookieHeader = c.req.header("cookie") ?? null;
  const raw = parseCookieHeader(cookieHeader, c.env.COOKIE_NAME);
  if (!raw) return null;
  const tokenHash = await hashRawToken(raw, c.env.SESSION_SECRET);
  const now = Math.floor(Date.now() / 1000);
  const row = await c.env.DB.prepare(
    `SELECT t.user_id AS user_id, u.is_admin AS is_admin
       FROM user_tokens t
       JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ?1 AND t.expires_at > ?2`
  ).bind(tokenHash, now).first<{ user_id: string; is_admin: number }>();
  if (!row) return null;
  // fire-and-forget touch
  c.env.DB.prepare(`UPDATE user_tokens SET last_used_at = ?1 WHERE token_hash = ?2`)
    .bind(now, tokenHash).run().catch(() => {});
  return { userId: row.user_id, isAdmin: !!row.is_admin };
}

export const requireAuth: MiddlewareHandler<Env> = async (c, next) => {
  const u = await readSessionUser(c);
  if (!u) return c.json({ error: "unauthorized" }, 401);
  c.set("userId", u.userId);
  c.set("isAdmin", u.isAdmin);
  await next();
};

export const requireAdmin: MiddlewareHandler<Env> = async (c, next) => {
  const u = await readSessionUser(c);
  if (!u) return c.json({ error: "unauthorized" }, 401);
  if (!u.isAdmin) return c.json({ error: "forbidden" }, 403);
  c.set("userId", u.userId);
  c.set("isAdmin", true);
  await next();
};
