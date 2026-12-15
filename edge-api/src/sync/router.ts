/**
 * Account sync — small JSON documents per user, last write wins per key.
 *   conversations      chat history (merged on the client by conversation id, with tombstones)
 *   preferences        theme, mascot look, answer preferences
 *   creation:<id>      one saved creation (deck, doc, image ≤ ~600 KB)
 */
import { Hono, type Context } from "hono";
import type { Database } from "../gates";

export const syncRouter = new Hono();

const keyPattern = /^(?:conversations|preferences|creation:[A-Za-z0-9_-]{1,64})$/;
const MAX_BYTES = 900_000; // stays under the D1 row limit
const MAX_CREATIONS = 60;

const db = (c: Context) => c.env.DB as Database;

export function validSyncKey(key: string) { return keyPattern.test(key); }

syncRouter.get("/", async c => {
  const prefix = c.req.query("prefix") ?? "";
  if (prefix !== "creation:") return c.json({ error: "Unknown prefix" }, 400);
  const { rows } = await db(c).query(
    "SELECT sync_key, payload, updated_at FROM user_sync WHERE user_id = ? AND sync_key LIKE 'creation:%' ORDER BY updated_at DESC LIMIT ?",
    [c.get("userId"), MAX_CREATIONS]);
  return c.json({ items: rows.map(row => ({ key: String(row.sync_key), payload: JSON.parse(String(row.payload)), updatedAt: Number(row.updated_at) })) });
});

syncRouter.get("/:key", async c => {
  const key = c.req.param("key");
  if (!validSyncKey(key)) return c.json({ error: "Unknown sync key" }, 400);
  const { rows } = await db(c).query("SELECT payload, updated_at FROM user_sync WHERE user_id = ? AND sync_key = ?", [c.get("userId"), key]);
  if (!rows[0]) return c.json({ payload: null, updatedAt: 0 });
  return c.json({ payload: JSON.parse(String(rows[0].payload)), updatedAt: Number(rows[0].updated_at) });
});

syncRouter.put("/:key", async c => {
  const key = c.req.param("key");
  if (!validSyncKey(key)) return c.json({ error: "Unknown sync key" }, 400);
  const text = await c.req.text();
  if (text.length > MAX_BYTES) return c.json({ error: "This item is too large to sync. It stays on this device." }, 413);
  let body: { payload?: unknown };
  try { body = JSON.parse(text); } catch { return c.json({ error: "Invalid JSON" }, 400); }
  if (body.payload === undefined) return c.json({ error: "payload is required" }, 400);
  const updatedAt = Date.now();
  await db(c).query(
    "INSERT INTO user_sync (user_id, sync_key, payload, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, sync_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at",
    [c.get("userId"), key, JSON.stringify(body.payload), updatedAt]);
  return c.json({ ok: true, updatedAt });
});

syncRouter.delete("/:key", async c => {
  const key = c.req.param("key");
  if (!validSyncKey(key)) return c.json({ error: "Unknown sync key" }, 400);
  await db(c).query("DELETE FROM user_sync WHERE user_id = ? AND sync_key = ?", [c.get("userId"), key]);
  return c.json({ ok: true });
});
