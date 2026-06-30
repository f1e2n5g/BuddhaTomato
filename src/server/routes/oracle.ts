// routes/oracle.ts · public MiniMax-powered deity persona answers
import { Hono } from "hono";
import type { Bindings, Variables } from "../bindings";
import { chatCompletion } from "../minimax";
import { ORACLE_DEITIES, buildOracleSystemPrompt, findOracleDeity } from "../../shared/oracle";
import { readSessionUser } from "../middleware";
import { cleanText } from "../security";
import { getSummaryStats } from "../stats-aggregate";

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.get("/deities", (c) => c.json({ deities: ORACLE_DEITIES }));

app.get("/threads", async (c) => {
  const user = await readSessionUser(c);
  if (!user) return c.json({ threads: [] });
  const { results } = await c.env.DB.prepare(
    `SELECT id, deity_id AS deityId, title, created_at AS createdAt, updated_at AS updatedAt
       FROM oracle_threads
      WHERE user_id = ?1
      ORDER BY updated_at DESC
      LIMIT 30`
  ).bind(user.userId).all();
  return c.json({ threads: results });
});

app.get("/threads/:id/messages", async (c) => {
  const user = await readSessionUser(c);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  const thread = await c.env.DB.prepare(`SELECT id FROM oracle_threads WHERE id = ?1 AND user_id = ?2`)
    .bind(c.req.param("id"), user.userId).first();
  if (!thread) return c.json({ error: "not_found" }, 404);
  const { results } = await c.env.DB.prepare(
    `SELECT id, role, content, created_at AS createdAt
       FROM oracle_messages
      WHERE thread_id = ?1
      ORDER BY created_at ASC
      LIMIT 80`
  ).bind(c.req.param("id")).all();
  return c.json({ messages: results });
});

app.post("/ask", async (c) => {
  const user = await readSessionUser(c);
  const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
  const deityId = String(body.deityId ?? "").trim();
  const question = cleanText(body.question, 1200);
  const mode = String(body.mode ?? "guidance");
  const threadId = typeof body.threadId === "string" && body.threadId ? body.threadId : crypto.randomUUID();
  const deity = findOracleDeity(deityId);

  if (!deity) return c.json({ error: "unknown_deity" }, 400);
  if (!question) return c.json({ error: "missing_question" }, 400);
  if (question.length > 1200) return c.json({ error: "question_too_long" }, 413);
  if (!c.env.MINIMAX_API_KEY) return c.json({ error: "MINIMAX_API_KEY secret not set" }, 503);

  try {
    let memory = "";
    if (user) {
      const stats = await getSummaryStats(c.env, user.userId, 480).catch(() => null);
      if (stats) {
        memory = `\n使用者近期修行摘要：今日功德 ${stats.todayMerit}，累積功德 ${stats.totalMerit}，連續 ${stats.streakDays} 天，今日專注 ${stats.todayFocusMin} 分鐘。只可用這些摘要，不要聲稱讀取私人完整紀錄。`;
      }
    }
    const modeLine = mode === "before_focus"
      ? "這次請給專注前開示：協助立意、收斂目標，最後給一個可立即開始的短句。"
      : mode === "after_focus"
        ? "這次請給完成後回向：肯定完成、協助簡短回顧，最後給下一步。"
        : mode === "unstuck"
          ? "這次請做卡關拆解：先安定，再拆成最多三個下一步。"
          : "這次請給一般靈感回應。";
    const result = await chatCompletion({
      baseUrl: c.env.MINIMAX_API_BASE,
      apiKey: c.env.MINIMAX_API_KEY,
      model: c.env.MINIMAX_CHAT_MODEL,
      temperature: 0.76,
      maxTokens: 760,
      messages: [
        { role: "system", content: `${buildOracleSystemPrompt(deity)}\n${modeLine}${memory}` },
        { role: "user", content: question },
      ],
    });

    if (user) {
      const title = question.slice(0, 32) || deity.name;
      await c.env.DB.prepare(
        `INSERT INTO oracle_threads (id, user_id, deity_id, title, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, unixepoch(), unixepoch())
         ON CONFLICT(id) DO UPDATE SET updated_at = unixepoch(), deity_id = excluded.deity_id`
      ).bind(threadId, user.userId, deity.id, title).run();
      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO oracle_messages (id, thread_id, role, content, created_at) VALUES (?1, ?2, 'user', ?3, unixepoch())`
        ).bind(crypto.randomUUID(), threadId, question),
        c.env.DB.prepare(
          `INSERT INTO oracle_messages (id, thread_id, role, content, created_at) VALUES (?1, ?2, 'assistant', ?3, unixepoch())`
        ).bind(crypto.randomUUID(), threadId, result.content),
      ]);
    }

    return c.json({
      answer: result.content,
      deity,
      threadId: user ? threadId : null,
      finishReason: result.finishReason,
      traceId: result.traceId,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return c.json({ error: `MiniMax 失敗：${message}` }, 502);
  }
});

export default app;
