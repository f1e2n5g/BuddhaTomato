// routes/admin.ts · admin-only track management
import { Hono } from "hono";
import type { Context } from "hono";
import type { Bindings, Variables } from "../bindings";
import { requireAdmin } from "../middleware";
import type { TrackRow } from "../db";
import { generateMusic } from "../minimax";
import { cleanText } from "../security";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
app.use("*", requireAdmin);
type AdminContext = Context<{ Bindings: Bindings; Variables: Variables }>;

const MAX_UPLOAD = 25 * 1024 * 1024; // 25 MB

const SAFE_ID = /^[a-z0-9][a-z0-9-_]{0,63}$/;

async function audit(c: AdminContext, action: string, targetType: string, targetId: string | null, detail?: unknown): Promise<void> {
  await c.env.DB.prepare(
    `INSERT INTO admin_audit_logs (id, actor_id, action, target_type, target_id, detail_json)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
  ).bind(crypto.randomUUID(), c.get("userId"), action, targetType, targetId, detail ? JSON.stringify(detail).slice(0, 4000) : null).run();
}

app.get("/tracks", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, title, category, duration_seconds, r2_key, content_type,
            is_published, source_prompt, created_at
       FROM tracks ORDER BY created_at DESC`
  ).all<TrackRow>();
  return c.json(results);
});

app.post("/tracks", async (c) => {
  const ct = c.req.header("content-type") ?? "";
  if (!ct.toLowerCase().startsWith("multipart/form-data")) {
    return c.json({ error: "expected multipart/form-data" }, 400);
  }
  const cl = Number(c.req.header("content-length") ?? 0);
  if (cl && cl > MAX_UPLOAD + 4096) return c.json({ error: "file too large (>25MB)" }, 413);

  const form = await c.req.formData();
  const file = form.get("file");
  const id = String(form.get("id") ?? "").toLowerCase().trim();
  const title = String(form.get("title") ?? "").trim();
  const category = String(form.get("category") ?? "").trim();
  const sourcePrompt = form.get("sourcePrompt") ? String(form.get("sourcePrompt")) : null;

  // Workers have a `File` global from @cloudflare/workers-types; cast through
  // unknown because TS otherwise sees the DOM `File` from lib.dom.d.ts which
  // isn't included for the server tsconfig.
  const fileObj = file as unknown as { size: number; name: string; type: string; stream: () => ReadableStream } | null;
  if (!fileObj) return c.json({ error: "missing file" }, 400);
  if (fileObj.size > MAX_UPLOAD) return c.json({ error: "file too large (>25MB)" }, 413);
  if (!SAFE_ID.test(id)) return c.json({ error: "id must match /^[a-z0-9][a-z0-9-_]{0,63}$/" }, 400);
  if (title.length === 0) return c.json({ error: "missing title" }, 400);
  if (category !== "focus" && category !== "break") return c.json({ error: "category must be focus|break" }, 400);

  const ext = fileObj.name.match(/\.(mp3|ogg|m4a|webm|wav)$/i)?.[1]?.toLowerCase() ?? "mp3";
  const contentType = fileObj.type || (ext === "mp3" ? "audio/mpeg" : `audio/${ext}`);
  const r2Key = `tracks/${id}.${ext}`;

  const exists = await c.env.DB.prepare(`SELECT id FROM tracks WHERE id = ?1 OR r2_key = ?2`)
    .bind(id, r2Key).first();
  if (exists) return c.json({ error: "id or r2_key already exists" }, 409);

  await c.env.MUSIC.put(r2Key, fileObj.stream(), {
    httpMetadata: { contentType },
  });

  await c.env.DB.prepare(
    `INSERT INTO tracks (id, title, category, r2_key, content_type, uploaded_by, source_prompt)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
  ).bind(id, title, category, r2Key, contentType, c.get("userId"), sourcePrompt).run();
  await audit(c, "track.create", "track", id, { title, category, r2Key });

  return c.json({ id, title, category, r2Key }, 201);
});

/* ============================================================
   POST /api/admin/generate
   body: { id, title, category, prompt, lyrics?, isInstrumental? }
   → 呼叫 MiniMax Music 2.6 → 把 URL 內容存到 R2 → 寫 D1 row
   ============================================================ */
app.post("/generate", async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const id = String(body.id ?? "").toLowerCase().trim();
  const title = String(body.title ?? "").trim();
  const category = String(body.category ?? "").trim();
  const prompt = String(body.prompt ?? "").trim();
  const lyrics = body.lyrics ? String(body.lyrics) : undefined;
  const isInstrumental = !!body.isInstrumental;
  const sourcePrompt = (prompt + (lyrics ? "\n\n--- lyrics ---\n" + lyrics : "")).slice(0, 8000);

  if (!SAFE_ID.test(id)) return c.json({ error: "id must match /^[a-z0-9][a-z0-9-_]{0,63}$/" }, 400);
  if (!title) return c.json({ error: "missing title" }, 400);
  if (category !== "focus" && category !== "break") return c.json({ error: "category must be focus|break" }, 400);
  if (!prompt) return c.json({ error: "missing prompt" }, 400);
  if (!c.env.MINIMAX_API_KEY) return c.json({ error: "MINIMAX_API_KEY secret not set" }, 503);

  const exists = await c.env.DB.prepare(`SELECT id FROM tracks WHERE id = ?1 OR r2_key = ?2`)
    .bind(id, `tracks/${id}.mp3`).first();
  if (exists) return c.json({ error: "id already exists" }, 409);

  let result;
  try {
    result = await generateMusic({
      baseUrl: c.env.MINIMAX_API_BASE,
      apiKey: c.env.MINIMAX_API_KEY,
      model: c.env.MINIMAX_MUSIC_MODEL,
      prompt,
      lyrics,
      isInstrumental,
    });
  } catch (e: any) {
    return c.json({ error: `MiniMax 失敗：${e?.message || e}` }, 502);
  }

  // 取二進位音檔（可能從 inline hex 或 url）
  let audio: ArrayBuffer;
  if (result.audioHex) {
    audio = hexToArrayBuffer(result.audioHex);
  } else if (result.audioUrl) {
    const r = await fetch(result.audioUrl);
    if (!r.ok) return c.json({ error: `下載遠端音檔失敗 HTTP ${r.status}` }, 502);
    audio = await r.arrayBuffer();
  } else {
    return c.json({ error: "MiniMax 沒回傳音訊" }, 502);
  }

  if (audio.byteLength > MAX_UPLOAD) {
    return c.json({ error: `音檔過大 ${audio.byteLength} bytes` }, 413);
  }

  const r2Key = `tracks/${id}.mp3`;
  await c.env.MUSIC.put(r2Key, audio, {
    httpMetadata: { contentType: "audio/mpeg" },
  });

  await c.env.DB.prepare(
    `INSERT INTO tracks (id, title, category, r2_key, content_type, uploaded_by, source_prompt, duration_seconds)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
  ).bind(id, title, category, r2Key, "audio/mpeg", c.get("userId"), sourcePrompt, result.durationMs ? Math.round(result.durationMs / 1000) : null).run();
  await audit(c, "track.generate", "track", id, { title, category, sizeBytes: audio.byteLength });

  return c.json({ id, title, category, r2Key, durationMs: result.durationMs, sizeBytes: audio.byteLength }, 201);
});

function hexToArrayBuffer(hex: string): ArrayBuffer {
  const clean = hex.replace(/\s+/g, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.substr(i * 2, 2), 16);
  }
  return out.buffer;
}

const updateTrack = async (c: AdminContext) => {
  const id = c.req.param("id") ?? "";
  const body = await c.req.json().catch(() => ({} as any));
  const sets: string[] = [];
  const vals: any[] = [];
  if (typeof body.title === "string") { sets.push(`title = ?${sets.length + 2}`); vals.push(body.title); }
  if (body.category === "focus" || body.category === "break") {
    sets.push(`category = ?${sets.length + 2}`); vals.push(body.category);
  }
  if (typeof body.isPublished === "boolean") {
    sets.push(`is_published = ?${sets.length + 2}`); vals.push(body.isPublished ? 1 : 0);
  }
  if (typeof body.durationSeconds === "number") {
    sets.push(`duration_seconds = ?${sets.length + 2}`); vals.push(Math.round(body.durationSeconds));
  }
  if (!sets.length) return c.json({ error: "nothing to update" }, 400);
  await c.env.DB.prepare(`UPDATE tracks SET ${sets.join(", ")} WHERE id = ?1`)
    .bind(id, ...vals).run();
  await audit(c, "track.update", "track", id, body);
  return c.json({ ok: true });
};

app.patch("/tracks/:id", updateTrack);
app.put("/tracks/:id", updateTrack);

app.delete("/tracks/:id", async (c) => {
  const id = c.req.param("id") ?? "";
  const row = await c.env.DB.prepare(`SELECT r2_key FROM tracks WHERE id = ?1`)
    .bind(id).first<{ r2_key: string }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  if (!row.r2_key.startsWith(c.env.TRACK_PSEUDO_PREFIX)) {
    await c.env.MUSIC.delete(row.r2_key);
  }
  await c.env.DB.prepare(`DELETE FROM tracks WHERE id = ?1`).bind(id).run();
  await audit(c, "track.delete", "track", id);
  return new Response(null, { status: 204 });
});

/* ============================================================
   GET /api/admin/users — 列出所有用戶
   ============================================================ */
app.get("/users", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, email, is_admin, created_at FROM users ORDER BY created_at DESC`
  ).all<{ id: string; email: string; is_admin: number; created_at: number }>();
  return c.json(results);
});

/* ============================================================
   PATCH /api/admin/users/:id — 更新用戶（撤銷/授予 admin）
   ============================================================ */
const updateUser = async (c: AdminContext) => {
  const userId = c.req.param("id") ?? "";
  const body = await c.req.json().catch(() => ({} as any));
  
  // 防止最後一個 admin 被撤銷
  if (typeof body.isAdmin === "boolean" && !body.isAdmin) {
    const adminCount = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE is_admin = 1`).first<{ n: number }>();
    if ((adminCount?.n ?? 0) <= 1) {
      return c.json({ error: "至少需要保留一位住持" }, 400);
    }
  }
  
  const sets: string[] = [];
  const vals: any[] = [];
  if (typeof body.isAdmin === "boolean") {
    sets.push(`is_admin = ?${sets.length + 2}`);
    vals.push(body.isAdmin ? 1 : 0);
  }
  
  if (!sets.length) return c.json({ error: "nothing to update" }, 400);
  
  await c.env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?1`)
    .bind(userId, ...vals).run();
  await audit(c, "user.update", "user", userId, body);
  
  return c.json({ ok: true });
};

app.patch("/users/:id", updateUser);
app.put("/users/:id", updateUser);

/* ============================================================
   GET /api/admin/stats — 系統統計數據
   ============================================================ */
app.get("/stats", async (c) => {
  const userCount = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM users`).first<{ n: number }>();
  const sessionCount = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM sessions`).first<{ n: number }>();
  const trackCount = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM tracks`).first<{ n: number }>();
  const totalFocusMin = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(duration_minutes), 0) AS total FROM sessions WHERE type = 'focus'`
  ).first<{ total: number }>();
  
  // 今日統計
  const todayStart = Math.floor(Date.now() / 1000) - 86400;
  const todaySessions = await c.env.DB.prepare(
    `SELECT COUNT(*) AS n FROM sessions
      WHERE (CASE WHEN started_at > 1000000000000 THEN CAST(started_at / 1000 AS INTEGER) ELSE started_at END) >= ?1`
  ).bind(todayStart).first<{ n: number }>();
  const todayFocusMin = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(duration_minutes), 0) AS total FROM sessions
      WHERE type = 'focus'
        AND (CASE WHEN started_at > 1000000000000 THEN CAST(started_at / 1000 AS INTEGER) ELSE started_at END) >= ?1`
  ).bind(todayStart).first<{ total: number }>();
  
  return c.json({
    users: userCount?.n ?? 0,
    sessions: sessionCount?.n ?? 0,
    tracks: trackCount?.n ?? 0,
    totalFocusMinutes: totalFocusMin?.total ?? 0,
    todaySessions: todaySessions?.n ?? 0,
    todayFocusMinutes: todayFocusMin?.total ?? 0,
  });
});

/* ============================================================
   GET /api/admin/recent-sessions — 最近 50 筆會話記錄
   ============================================================ */
app.get("/recent-sessions", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.user_id, u.email, s.started_at, s.completed_at, 
            s.duration_minutes, s.type, s.task_label
     FROM sessions s
     LEFT JOIN users u ON s.user_id = u.id
     ORDER BY s.started_at DESC
     LIMIT 50`
  ).all();
  return c.json(results);
});

app.get("/content", async (c) => {
  const [rituals, soundscapes, prayers, auditRows] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, title, pantheon, purpose, deity_id AS deityId, track_id AS trackId, accent, prompt, is_published AS isPublished
         FROM ritual_presets ORDER BY created_at DESC`
    ).all(),
    c.env.DB.prepare(
      `SELECT id, title, purpose, layers_json AS layersJson, is_published AS isPublished
         FROM soundscape_presets ORDER BY created_at DESC`
    ).all(),
    c.env.DB.prepare(
      `SELECT id, display_name AS displayName, content, status, report_count AS reportCount, created_at AS createdAt
         FROM public_prayers ORDER BY created_at DESC LIMIT 80`
    ).all(),
    c.env.DB.prepare(
      `SELECT l.id, u.email AS actorEmail, l.action, l.target_type AS targetType, l.target_id AS targetId, l.detail_json AS detailJson, l.created_at AS createdAt
         FROM admin_audit_logs l
         LEFT JOIN users u ON u.id = l.actor_id
         ORDER BY l.created_at DESC LIMIT 80`
    ).all(),
  ]);
  return c.json({
    rituals: rituals.results,
    soundscapes: soundscapes.results,
    prayers: prayers.results,
    auditLogs: auditRows.results,
    minimax: {
      configured: !!c.env.MINIMAX_API_KEY,
      chatModel: c.env.MINIMAX_CHAT_MODEL,
      musicModel: c.env.MINIMAX_MUSIC_MODEL,
    },
  });
});

app.patch("/content/prayers/:id", async (c) => {
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const status = String(body.status ?? "");
  if (!["pending", "approved", "rejected", "reported"].includes(status)) return c.json({ error: "bad_status" }, 400);
  await c.env.DB.prepare(
    `UPDATE public_prayers SET status = ?1, reviewed_at = unixepoch(), reviewed_by = ?2 WHERE id = ?3`
  ).bind(status, c.get("userId"), c.req.param("id")).run();
  await audit(c, "prayer.moderate", "public_prayer", c.req.param("id"), { status });
  return c.json({ ok: true });
});

app.post("/content/rituals", async (c) => {
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const id = cleanText(body.id, 64).toLowerCase();
  const title = cleanText(body.title, 80);
  const purpose = cleanText(body.purpose, 240);
  const pantheon = String(body.pantheon ?? "neutral");
  if (!SAFE_ID.test(id) || !title || !purpose || !["east", "west", "neutral"].includes(pantheon)) {
    return c.json({ error: "bad_ritual" }, 400);
  }
  await c.env.DB.prepare(
    `INSERT INTO ritual_presets (id, title, pantheon, purpose, deity_id, track_id, accent, prompt, is_published)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, pantheon = excluded.pantheon, purpose = excluded.purpose,
       deity_id = excluded.deity_id, track_id = excluded.track_id, accent = excluded.accent, prompt = excluded.prompt,
       updated_at = unixepoch()`
  ).bind(
    id,
    title,
    pantheon,
    purpose,
    cleanText(body.deityId, 64) || null,
    cleanText(body.trackId, 64) || null,
    cleanText(body.accent, 20) || null,
    cleanText(body.prompt, 600) || null,
  ).run();
  await audit(c, "ritual.upsert", "ritual", id, { title, pantheon });
  return c.json({ id, title }, 201);
});

export default app;
