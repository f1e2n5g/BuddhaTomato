// routes/tracks.ts · public track list + Range-aware stream
import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import type { TrackRow } from "../db";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.get("/", async (c) => {
  const category = c.req.query("category");
  let sql = `SELECT id, title, category, duration_seconds, r2_key
               FROM tracks WHERE is_published = 1`;
  const args: any[] = [];
  if (category === "focus" || category === "break") {
    sql += ` AND category = ?1`;
    args.push(category);
  }
  sql += ` ORDER BY created_at ASC`;
  const { results } = await c.env.DB.prepare(sql).bind(...args)
    .all<Pick<TrackRow, "id" | "title" | "category" | "duration_seconds" | "r2_key">>();
  const pseudo = c.env.TRACK_PSEUDO_PREFIX;
  return c.json(results.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.category,
    durationSeconds: t.duration_seconds,
    source: t.r2_key.startsWith(pseudo) ? "synth" : "r2",
    synthKey: t.r2_key.startsWith(pseudo) ? t.r2_key.slice(pseudo.length) : null,
    streamUrl: t.r2_key.startsWith(pseudo) ? null : `/api/tracks/${encodeURIComponent(t.id)}/stream`,
  })));
});

app.get("/:id/stream", async (c) => {
  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    `SELECT r2_key, content_type, is_published FROM tracks WHERE id = ?1`
  ).bind(id).first<Pick<TrackRow, "r2_key" | "content_type" | "is_published">>();
  if (!row || !row.is_published) return c.json({ error: "not_found" }, 404);
  if (row.r2_key.startsWith(c.env.TRACK_PSEUDO_PREFIX)) {
    return c.json({ error: "synth_fallback" }, 404);
  }

  const rangeHeader = c.req.header("range");

  // Need total size to construct Content-Range. HEAD is cheap on R2.
  const head = await c.env.MUSIC.head(row.r2_key);
  if (!head) return c.json({ error: "not_found" }, 404);
  const total = head.size;

  let offset: number | undefined;
  let length: number | undefined;
  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (m) {
      const startStr = m[1], endStr = m[2];
      if (startStr === "" && endStr !== "") {
        // suffix range: last N bytes
        const n = Math.min(Number(endStr), total);
        offset = Math.max(0, total - n);
        length = n;
      } else if (startStr !== "") {
        offset = Math.max(0, Number(startStr));
        if (endStr !== "") {
          length = Math.min(Number(endStr), total - 1) - offset + 1;
        } else {
          length = total - offset;
        }
      }
    }
  }

  const obj = await c.env.MUSIC.get(row.r2_key, {
    range: offset != null ? { offset, length } : undefined,
  });
  if (!obj) return c.json({ error: "not_found" }, 404);

  const headers = new Headers();
  headers.set("content-type", row.content_type || "audio/mpeg");
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "public, max-age=3600");
  headers.set("etag", obj.httpEtag);

  if (offset != null && length != null) {
    const end = offset + length - 1;
    headers.set("content-range", `bytes ${offset}-${end}/${total}`);
    headers.set("content-length", String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set("content-length", String(total));
  return new Response(obj.body, { status: 200, headers });
});

export default app;
