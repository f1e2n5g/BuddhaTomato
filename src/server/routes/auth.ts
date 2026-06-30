// routes/auth.ts · register / login / logout
import { Hono } from "hono";
import type { Context } from "hono";
import type { Bindings, Variables } from "../bindings";
import { hashPassword, verifyPassword, newSessionToken, hashRawToken,
         cookieSerialize, parseCookieHeader } from "../auth";
import type { UserRow } from "../db";
import { clearCsrfCookie, setCsrfCookie } from "../security";

type Env = { Bindings: Bindings; Variables: Variables };
const app = new Hono<Env>();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(email: unknown, password: unknown): { email: string; password: string } | string {
  if (typeof email !== "string" || !EMAIL_RE.test(email)) return "請輸入有效的 Email";
  if (typeof password !== "string" || password.length < 6) return "密碼至少 6 碼";
  return { email: email.toLowerCase().trim(), password };
}

async function issueCookie(c: Context<Env>, userId: string) {
  const tok = await newSessionToken(c.env.SESSION_SECRET);
  await c.env.DB.prepare(
    `INSERT INTO user_tokens (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)`
  ).bind(tok.tokenHash, userId, tok.expiresAt).run();
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", cookieSerialize(c.env.COOKIE_NAME, tok.raw, {
    maxAge: tok.expiresAt - Math.floor(Date.now() / 1000),
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
  }));
  await setCsrfCookie(c);
}

app.post("/register", async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const v = validate(body.email, body.password);
  if (typeof v === "string") return c.json({ error: v }, 400);

  const existing = await c.env.DB.prepare(`SELECT id FROM users WHERE email = ?1`).bind(v.email).first();
  if (existing) return c.json({ error: "此 Email 已註冊，請改為登入" }, 409);

  const id = crypto.randomUUID();
  const hash = await hashPassword(v.password);
  await c.env.DB.prepare(
    `INSERT INTO users (id, email, password_hash, is_admin)
     SELECT ?1, ?2, ?3, CASE WHEN NOT EXISTS (SELECT 1 FROM users LIMIT 1) THEN 1 ELSE 0 END`
  ).bind(id, v.email, hash).run();
  const row = await c.env.DB.prepare(`SELECT is_admin FROM users WHERE id = ?1`).bind(id).first<{ is_admin: number }>();

  await issueCookie(c, id);
  return c.json({ id, email: v.email, isAdmin: !!row?.is_admin }, 201);
});

app.post("/login", async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const v = validate(body.email, body.password);
  if (typeof v === "string") return c.json({ error: v }, 400);

  const row = await c.env.DB.prepare(
    `SELECT id, password_hash, is_admin FROM users WHERE email = ?1`
  ).bind(v.email).first<Pick<UserRow, "id" | "password_hash" | "is_admin">>();
  if (!row) return c.json({ error: "帳號或密碼錯誤" }, 401);
  const ok = await verifyPassword(v.password, row.password_hash);
  if (!ok) return c.json({ error: "帳號或密碼錯誤" }, 401);

  await issueCookie(c, row.id);
  return c.json({ id: row.id, email: v.email, isAdmin: !!row.is_admin });
});

app.post("/logout", async (c) => {
  const raw = parseCookieHeader(c.req.header("cookie") ?? null, c.env.COOKIE_NAME);
  if (raw) {
    const h = await hashRawToken(raw, c.env.SESSION_SECRET);
    await c.env.DB.prepare(`DELETE FROM user_tokens WHERE token_hash = ?1`).bind(h).run();
  }
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", cookieSerialize(c.env.COOKIE_NAME, "", {
    maxAge: 0, httpOnly: true, secure: isHttps, sameSite: "Lax", path: "/",
  }));
  clearCsrfCookie(c);
  return new Response(null, { status: 204 });
});

export default app;
