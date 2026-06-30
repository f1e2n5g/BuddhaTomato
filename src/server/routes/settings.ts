// routes/settings.ts · GET / PUT user_settings
import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { requireAuth } from "../middleware";
import { DEFAULT_SETTINGS, type SettingsRow } from "../db";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
app.use("*", requireAuth);

const STRING_FIELDS = ["buddha_style", "cinnabar", "matcha", "gold", "font"] as const;
const INT_FIELDS = [
  "work_minutes", "short_break_minutes", "long_break_minutes", "long_break_interval",
  "sound_on", "dark", "anim_intensity", "quotes_on",
] as const;
const ALL_FIELDS = [...STRING_FIELDS, ...INT_FIELDS] as const;

function shapeForClient(r: SettingsRow) {
  return {
    workMinutes: r.work_minutes,
    shortBreakMinutes: r.short_break_minutes,
    longBreakMinutes: r.long_break_minutes,
    longBreakInterval: r.long_break_interval,
    soundOn: !!r.sound_on,
    dark: !!r.dark,
    buddhaStyle: r.buddha_style,
    cinnabar: r.cinnabar,
    matcha: r.matcha,
    gold: r.gold,
    font: r.font,
    animIntensity: r.anim_intensity,
    quotesOn: !!r.quotes_on,
  };
}

function readClient(input: any): Partial<Record<typeof ALL_FIELDS[number], string | number>> {
  const out: Record<string, string | number> = {};
  const cs = (v: any) => v == null ? undefined : String(v);
  const ci = (v: any) => {
    if (v === true) return 1;
    if (v === false) return 0;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n) : undefined;
  };
  const map: Record<string, [string, "s" | "i"]> = {
    workMinutes: ["work_minutes", "i"],
    shortBreakMinutes: ["short_break_minutes", "i"],
    longBreakMinutes: ["long_break_minutes", "i"],
    longBreakInterval: ["long_break_interval", "i"],
    soundOn: ["sound_on", "i"],
    dark: ["dark", "i"],
    buddhaStyle: ["buddha_style", "s"],
    cinnabar: ["cinnabar", "s"],
    matcha: ["matcha", "s"],
    gold: ["gold", "s"],
    font: ["font", "s"],
    animIntensity: ["anim_intensity", "i"],
    quotesOn: ["quotes_on", "i"],
  };
  for (const [k, v] of Object.entries(input ?? {})) {
    const m = map[k];
    if (!m) continue;
    const conv = m[1] === "s" ? cs(v) : ci(v);
    if (conv !== undefined) out[m[0]] = conv;
  }
  return out as any;
}

async function ensureRow(c: { env: Bindings }, uid: string): Promise<SettingsRow> {
  const got = await c.env.DB.prepare(`SELECT * FROM user_settings WHERE user_id = ?1`)
    .bind(uid).first<SettingsRow>();
  if (got) return got;
  await c.env.DB.prepare(
    `INSERT INTO user_settings (user_id) VALUES (?1)`
  ).bind(uid).run();
  return {
    user_id: uid, updated_at: Math.floor(Date.now() / 1000),
    ...DEFAULT_SETTINGS,
  };
}

app.get("/", async (c) => {
  const uid = c.get("userId");
  const row = await ensureRow(c, uid);
  return c.json(shapeForClient(row));
});

app.put("/", async (c) => {
  const uid = c.get("userId");
  await ensureRow(c, uid);
  const body = await c.req.json().catch(() => ({}));
  const patch = readClient(body);
  const cols = Object.keys(patch);
  if (cols.length === 0) {
    const row = await c.env.DB.prepare(`SELECT * FROM user_settings WHERE user_id = ?1`)
      .bind(uid).first<SettingsRow>();
    return c.json(shapeForClient(row!));
  }
  const setSql = cols.map((k, i) => `${k} = ?${i + 2}`).join(", ");
  const values = cols.map((k) => (patch as any)[k]);
  await c.env.DB.prepare(
    `UPDATE user_settings SET ${setSql}, updated_at = unixepoch() WHERE user_id = ?1`
  ).bind(uid, ...values).run();
  const row = await c.env.DB.prepare(`SELECT * FROM user_settings WHERE user_id = ?1`)
    .bind(uid).first<SettingsRow>();
  return c.json(shapeForClient(row!));
});

export default app;
