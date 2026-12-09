/**
 * Briefs Router - Daily briefs (Scheduled Cron 7:30 AM UTC)
 * Generates/refreshes daily brief content
 */

import { Hono } from "hono";
import type { Context } from "hono";
import type { Database } from "../gates/index";
import { getGates } from "../gates";

export const briefsRouter = new Hono();

briefsRouter.get("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId") || "1";
  const today = new Date().toISOString().split("T")[0];

  const result = await db.query(
    "SELECT * FROM daily_briefs WHERE user_id = ? AND brief_date = ? ORDER BY created_at DESC LIMIT 1",
    [Number(userId), today]
  );

  if (result.rows.length === 0) {
    return c.json({
      brief: null,
      message: "No brief available for today yet",
      next_brief_at: "07:30 UTC"
    }, 404);
  }

  return c.json({ brief: result.rows[0] });
});

briefsRouter.post("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId") || "1";

  const gates = getGates(c);
  if (!gates?.llmRouter) {
    return c.json({ error: "LLM Router not initialized" }, 500);
  }

  // Check rate limit (with cooldown)
  const rateCheck = await gates.rateLimit.checkRateLimit(Number(userId));
  if (!rateCheck.allowed) {
    return c.json({
      error: "Rate limit exceeded",
      retry_after: rateCheck.headers?.["Retry-After"]
    }, 429);
  }

  // Generate daily brief
  const prompt = `Generate a concise 7:30 AM daily briefing with:
1. Key news headlines (3 bullets)
2. Important dates/reminders
3. Weather summary
4. Motivational quote

Format as pipe-delimited blocks:
AIM|Daily Brief Summary
ALGO|Step-by-step approach
CODE|if applicable, any code snippets
VIVA|Key points to remember
SLIDE|Bullet points for each section`;

  try {
    const result = await gates.llmRouter.route(Number(userId), prompt, {
      maxTokens: 500,
    });

    const today = new Date().toISOString().split("T")[0];
    const contentHash = gates.deterministic.generateHash(result.output);

    await db.query(
      `INSERT INTO daily_briefs (user_id, brief_date, summary_json, content_hash)
       VALUES (?, ?, ?, ?)`,
      [Number(userId), today, JSON.stringify({
        content: result.output,
        provider: result.provider,
        model: result.model,
      }), contentHash]
    );

    return c.json({
      brief: {
        user_id: Number(userId),
        brief_date: today,
        summary_json: JSON.stringify({
          content: result.output,
          provider: result.provider,
          tokens_used: result.tokensUsed,
        }),
      },
      tokens_used: result.tokensUsed,
      headers: result.headers,
    }, 201);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    const status = message === "Daily token budget reached"
      ? 429
      : message.startsWith("No LLM provider is configured")
        ? 503
        : 500;
    return c.json({ error: message }, status);
  }
});

briefsRouter.post("/generate", async (c: Context) => {
  // Force generate a new brief (bypasses cache)
  const db = c.env.DB as Database;
  const body = await c.req.json();
  const userId = body.userId || 1;

  const today = new Date().toISOString().split("T")[0];

  // Create fresh brief with placeholder
  const brief = {
    user_id: userId,
    brief_date: today,
    summary_json: JSON.stringify({
      content: "Daily brief placeholder - run automated generation",
      generated_at: new Date().toISOString(),
    }),
  };

  const result = await db.query(
    `INSERT INTO daily_briefs (user_id, brief_date, summary_json)
     VALUES (?, ?, ?)`,
    [userId, today, brief.summary_json]
  );

  return c.json({ brief: result.rows[result.rows.length - 1] }, 201);
});