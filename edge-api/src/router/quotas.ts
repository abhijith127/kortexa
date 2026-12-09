/**
 * Quotas Router - Daily quota and rate limit management
 */

import { Hono } from "hono";
import type { Context } from "hono";
import type { Database } from "../gates/index";
import { getGates } from "../gates";

export const quotasRouter = new Hono();

quotasRouter.get("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId");

  if (!userId) {
    return c.json({ error: "userId required" }, 400);
  }

  const dayUtc = new Date().toISOString().split("T")[0];

  const result = await db.query(
    `SELECT q.tokens_used, q.tokens_remaining, q.last_llm_at, u.token_limit
     FROM daily_quotas q
     JOIN users u ON u.id = q.user_id
     WHERE q.user_id = ? AND q.day_utc = ?`,
    [userId, dayUtc]
  );

  if (result.rows.length === 0) {
    const user = await db.query("SELECT token_limit FROM users WHERE id = ?", [userId]);
    if (user.rows.length === 0) {
      return c.json({ error: "User not found" }, 404);
    }

    const tokenLimit = Number(user.rows[0].token_limit) || 10000;
    await db.query(
      `INSERT INTO daily_quotas (user_id, day_utc, tokens_used, tokens_remaining, last_llm_at)
       VALUES (?, ?, 0, ?, NULL)`,
      [userId, dayUtc, tokenLimit]
    );

    return c.json({
      tokens_used: 0,
      tokens_remaining: tokenLimit,
      token_limit: tokenLimit,
      last_llm_at: null,
    });
  }

  const row = result.rows[0];
  return c.json({
    tokens_used: row.tokens_used,
    tokens_remaining: row.tokens_remaining,
    token_limit: row.token_limit,
    last_llm_at: row.last_llm_at,
  });
});

quotasRouter.post("/deduct", async (c: Context) => {
  const db = c.env.DB as Database;
  const body = await c.req.json();
  const { user_id, tokens, is_byok = false } = body;

  if (!user_id) {
    return c.json({ error: "user_id required" }, 400);
  }

  // BYOK bypass
  if (is_byok) {
    return c.json({ success: true, tokens_deducted: tokens, message: "BYOK bypass active" });
  }

  const dayUtc = new Date().toISOString().split("T")[0];

  // Check current usage
  const result = await db.query(
    `SELECT q.tokens_used, q.tokens_remaining, u.token_limit
     FROM daily_quotas q
     JOIN users u ON u.id = q.user_id
     WHERE q.user_id = ? AND q.day_utc = ?`,
    [user_id, dayUtc]
  );

  if (result.rows.length === 0) {
    return c.json({ error: "No quota record found" }, 404);
  }

  const { tokens_used, tokens_remaining, token_limit } = result.rows[0];

  if (tokens > tokens_remaining) {
    return c.json({
      error: "Insufficient quota",
      remaining: tokens_remaining
    }, 403);
  }

  // Deduct tokens
  await db.query(
    `UPDATE daily_quotas
     SET tokens_used = tokens_used + ?,
         tokens_remaining = MAX(0, tokens_remaining - ?),
         last_llm_at = datetime('now')
     WHERE user_id = ? AND day_utc = ?`,
    [tokens, tokens, user_id, dayUtc]
  );

  return c.json({
    success: true,
    tokens_deducted: tokens,
    remaining: tokens_remaining - tokens,
    token_limit,
  });
});

quotasRouter.get("/cooldown", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId");

  if (!userId) {
    return c.json({ error: "userId required" }, 400);
  }

  const result = await db.query(
    "SELECT last_llm_at FROM daily_quotas WHERE user_id = ? ORDER BY day_utc DESC LIMIT 1",
    [userId]
  );

  if (result.rows.length === 0 || !result.rows[0].last_llm_at) {
    return c.json({ on_cooldown: false });
  }

  const lastLlm = new Date(result.rows[0].last_llm_at);
  const cooldownEnd = new Date(lastLlm.getTime() + 3000); // 3 second cooldown
  const now = new Date();

  if (now < cooldownEnd) {
    const retryAfter = Math.ceil((cooldownEnd.getTime() - now.getTime()) / 1000);
    return c.json({
      on_cooldown: true,
      retry_after: retryAfter
    });
  }

  return c.json({ on_cooldown: false });
});