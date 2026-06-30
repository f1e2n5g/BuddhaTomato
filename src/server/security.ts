import type { Context, MiddlewareHandler } from "hono";
import type { Bindings, Variables } from "./bindings";
import { cookieSerialize, parseCookieHeader, sha256Hex } from "./auth";

type Env = { Bindings: Bindings; Variables: Variables };

const CSRF_COOKIE = "bt_csrf";
const CSRF_HEADER = "x-bt-csrf";
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sign(secret: string, nonce: string): Promise<string> {
  return sha256Hex(`${nonce}:${secret}`).then((hex) => hex.slice(0, 32));
}

export async function makeCsrfToken(secret: string): Promise<string> {
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(18)));
  return `${nonce}.${await sign(secret, nonce)}`;
}

export async function verifyCsrfToken(secret: string, token: string | null): Promise<boolean> {
  if (!token) return false;
  const [nonce, got] = token.split(".");
  if (!nonce || !got) return false;
  const want = await sign(secret, nonce);
  if (want.length !== got.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export async function setCsrfCookie(c: Context<Env>): Promise<string> {
  const token = await makeCsrfToken(c.env.SESSION_SECRET);
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", cookieSerialize(CSRF_COOKIE, token, {
    maxAge: 60 * 60 * 24 * 30,
    httpOnly: false,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
  }), { append: true });
  return token;
}

export const csrfGuard: MiddlewareHandler<Env> = async (c, next) => {
  if (!c.req.path.startsWith("/api/") || !MUTATING.has(c.req.method)) {
    await next();
    return;
  }
  if (c.req.path === "/api/auth/login" || c.req.path === "/api/auth/register") {
    await next();
    return;
  }
  const cookieToken = parseCookieHeader(c.req.header("cookie") ?? null, CSRF_COOKIE);
  const headerToken = c.req.header(CSRF_HEADER) ?? null;
  if (!cookieToken || !headerToken || cookieToken !== headerToken || !(await verifyCsrfToken(c.env.SESSION_SECRET, cookieToken))) {
    return c.json({ error: "csrf_required" }, 403);
  }
  await next();
};

export function clearCsrfCookie(c: Context<Env>): void {
  const isHttps = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", cookieSerialize(CSRF_COOKIE, "", {
    maxAge: 0,
    httpOnly: false,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
  }), { append: true });
}

export const rateLimit: MiddlewareHandler<Env> = async (c, next) => {
  if (!c.req.path.startsWith("/api/")) {
    await next();
    return;
  }
  const ip = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for") ?? "local";
  const bucket = c.req.path.startsWith("/api/oracle") ? "oracle" : c.req.path.startsWith("/api/auth") ? "auth" : "api";
  const limit = bucket === "oracle" ? 24 : bucket === "auth" ? 20 : 180;
  const windowSeconds = 60;
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSeconds);
  const key = `${bucket}:${ip}:${windowStart}`;
  const row = await c.env.DB.prepare(`SELECT count FROM rate_limits WHERE key = ?1`).bind(key).first<{ count: number }>();
  const nextCount = (row?.count ?? 0) + 1;
  if (nextCount > limit) return c.json({ error: "rate_limited" }, 429);
  await c.env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, ?3)
     ON CONFLICT(key) DO UPDATE SET count = count + 1`
  ).bind(key, windowStart, nextCount).run();
  await next();
};

export function cleanText(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

