import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, title, pantheon, purpose, deity_id AS deityId, track_id AS trackId, accent, prompt
       FROM ritual_presets
      WHERE is_published = 1
      ORDER BY created_at ASC`
  ).all();
  return c.json({ rituals: results });
});

app.get("/soundscapes", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, title, purpose, layers_json AS layersJson
       FROM soundscape_presets
      WHERE is_published = 1
      ORDER BY created_at ASC`
  ).all();
  return c.json({ soundscapes: results });
});

export default app;

