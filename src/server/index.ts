// src/index.ts · Worker entry. Mounts Hono /api, falls back to Workers Assets.
import { Hono } from "hono";
import type { Bindings, Variables } from "./bindings";
import authRoutes from "./routes/auth";
import meRoute from "./routes/me";
import settingsRoutes from "./routes/settings";
import sessionsRoutes from "./routes/sessions";
import statsRoute from "./routes/stats";
import tracksRoutes from "./routes/tracks";
import adminRoutes from "./routes/admin";
import oracleRoutes from "./routes/oracle";
import focusRoutes from "./routes/focus";
import reflectionsRoutes from "./routes/reflections";
import ritualsRoutes from "./routes/rituals";
import communityRoutes from "./routes/community";
import shareCardsRoutes from "./routes/share-cards";
import { csrfGuard, rateLimit, setCsrfCookie } from "./security";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

// Always-on hardening headers for API responses.
app.use("/api/*", async (c, next) => {
  await next();
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("Referrer-Policy", "same-origin");
});
app.use("/api/*", rateLimit);
app.use("/api/*", csrfGuard);

app.route("/api/auth", authRoutes);
app.route("/api/me", meRoute);
app.route("/api/settings", settingsRoutes);
app.route("/api/sessions", sessionsRoutes);
app.route("/api/stats", statsRoute);
app.route("/api/tracks", tracksRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/oracle", oracleRoutes);
app.route("/api/focus", focusRoutes);
app.route("/api/reflections", reflectionsRoutes);
app.route("/api/rituals", ritualsRoutes);
app.route("/api/community", communityRoutes);
app.route("/api/share-cards", shareCardsRoutes);

app.get("/api/health", (c) => c.json({ ok: true, ts: Math.floor(Date.now() / 1000) }));
app.get("/api/csrf", async (c) => c.json({ token: await setCsrfCookie(c) }));

// Everything else → static asset (index.html for SPA misses)
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default { fetch: app.fetch };
