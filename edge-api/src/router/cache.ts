/**
 * Cache Router - Campus cache operations (Gate 3)
 */

import { Hono } from "hono";
import type { Context } from "hono";
// Local Database type definition
type Database = {
  query: (sql: string, params?: any[]) => Promise<{ rows: any[] }>;
};
import { CacheGate } from "../gates/tursoCache";
import { hashInput } from "../gates/deterministic";

export const cacheRouter = new Hono();

cacheRouter.get("/:key", async (c: Context) => {
  const db = c.env.DB as unknown as Database;
  const key = c.req.param("key") || "";

  const cache = new CacheGate(db);
  const result = await cache.lookup(1, key, {
    topic: c.req.query("topic") || undefined,
    mode: c.req.query("mode") || undefined,
  });

  if (!result.hit) {
    return c.json({ hit: false, cache_key: result.cache_key }, 404);
  }

  return c.json({
    hit: true,
    cache_key: result.cache_key,
    data: result.pipe_payload,
  });
});

cacheRouter.post("/:key", async (c: Context) => {
  const db = c.env.DB as unknown as Database;
  const key = c.req.param("key") || "";
  const body = await c.req.json() as {
    userId?: string | number;
    pipe_payload?: string;
    topic?: string;
    mode?: string;
    cache_type?: string;
    verified_by_usn?: string;
    [key: string]: any;
  };

  const cache = new CacheGate(db);
  const userId = body.userId !== undefined ? Number(body.userId) : 1;

  await cache.store({
    userId,
    question: key,
    pipePayload: body.pipe_payload ?? JSON.stringify(body),
    topic: body.topic,
    mode: body.mode || "student",
    cacheType: body.cache_type || "static",
    verifiedByUsn: body.verified_by_usn,
  });

  return c.json({ success: true, cache_key: key });
});

cacheRouter.post("/:key/verify", async (c: Context) => {
  const db = c.env.DB as unknown as Database;
  const key = c.req.param("key") || "";
  const body = await c.req.json() as { usn?: string };

  const cache = new CacheGate(db);
  const usn = body.usn || "";
  await cache.incrementVerifiedCount(key, usn);

  return c.json({ success: true, verified: true });
});

cacheRouter.get("/stats/:userId", async (c: Context) => {
  const db = c.env.DB as unknown as Database;
  const userId = c.req.param("userId");

  const cache = new CacheGate(db);
  const stats = await cache.getUserStats(Number(userId));

  return c.json(stats);
});

cacheRouter.get("/search", async (c: Context) => {
  const db = c.env.DB as unknown as Database;
  const query = c.req.query("q") || "";
  const topic = c.req.query("topic") || "";
  const limit = parseInt(c.req.query("limit") || "10");

  const searchKey = hashInput(query);

  let sql = "SELECT * FROM campus_cache WHERE cache_key LIKE ? OR question_norm LIKE ?";
  const params: any[] = [`%${searchKey}%`, `%${query}%`];

  if (topic) {
    sql += " AND topic = ?";
    params.push(topic);
  }

  sql += " ORDER BY verified_count DESC, created_at DESC LIMIT ?";
  params.push(limit);

  const result = await db.query(sql, params);

  return c.json({ results: result.rows, total: result.rows.length });
});