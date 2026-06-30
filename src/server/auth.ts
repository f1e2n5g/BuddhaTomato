// auth.ts · PBKDF2-SHA256 password hashing + opaque session tokens (sha256 + secret)
// Web Crypto only — no Node APIs (bcrypt won't run on Workers).

const ITER = 100_000;
const SALT_LEN = 16;
const KEY_LEN = 32;
const TOKEN_LEN = 32;
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const enc = new TextEncoder();

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hex(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
  return s;
}

async function pbkdf2(password: string, salt: Uint8Array, iter: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: iter, hash: "SHA-256" },
    key, KEY_LEN * 8
  );
  return new Uint8Array(bits);
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const derived = await pbkdf2(pw, salt, ITER);
  return `pbkdf2$sha256$${ITER}$${b64(salt)}$${b64(derived)}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 5 || parts[0] !== "pbkdf2" || parts[1] !== "sha256") return false;
  const iter = parseInt(parts[2], 10) || ITER;
  const salt = fromB64(parts[3]);
  const want = fromB64(parts[4]);
  const got = await pbkdf2(pw, salt, iter);
  if (got.length !== want.length) return false;
  // constant-time compare
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return hex(new Uint8Array(buf));
}

export interface SessionToken {
  raw: string;          // sent to client in Set-Cookie
  tokenHash: string;    // stored in user_tokens
  expiresAt: number;    // unix seconds
}

export async function newSessionToken(secret: string): Promise<SessionToken> {
  const raw = b64(crypto.getRandomValues(new Uint8Array(TOKEN_LEN)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  const tokenHash = await sha256Hex(raw + ":" + secret);
  const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  return { raw, tokenHash, expiresAt };
}

export async function hashRawToken(raw: string, secret: string): Promise<string> {
  return sha256Hex(raw + ":" + secret);
}

export function cookieSerialize(name: string, value: string, opts: {
  maxAge?: number; expires?: Date; secure?: boolean; sameSite?: "Lax" | "Strict" | "None";
  path?: string; httpOnly?: boolean;
} = {}): string {
  let s = `${name}=${value}`;
  if (opts.maxAge != null) s += `; Max-Age=${opts.maxAge}`;
  if (opts.expires) s += `; Expires=${opts.expires.toUTCString()}`;
  s += `; Path=${opts.path ?? "/"}`;
  if (opts.httpOnly !== false) s += "; HttpOnly";
  if (opts.secure) s += "; Secure";
  s += `; SameSite=${opts.sameSite ?? "Lax"}`;
  return s;
}

export function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  const parts = header.split(/;\s*/);
  for (const p of parts) {
    const eq = p.indexOf("=");
    if (eq < 0) continue;
    if (p.slice(0, eq) === name) return p.slice(eq + 1);
  }
  return null;
}
