/**
 * Users Router - User management routes
 */

import { Hono } from "hono";
import type { Context } from "hono";
import type { Database } from "../gates/index";

export const usersRouter = new Hono();

usersRouter.get("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const result = await db.query(
    "SELECT id, email, name, mode_pref, created_at FROM users LIMIT 100"
  );
  return c.json({ users: result.rows });
});

usersRouter.get("/:id", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = c.req.param("id");

  const result = await db.query(
    "SELECT id, email, name, usn, mode_pref, byok_json, created_at FROM users WHERE id = ?",
    [id]
  );

  if (result.rows.length === 0) {
    return c.json({ error: "User not found" }, 404);
  }

  return c.json({ user: result.rows[0] });
});

usersRouter.post("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const body = await c.req.json();

  const { email, name, usn, mode_pref, byok_json } = body;

  if (!email || !name) {
    return c.json({ error: "email and name required" }, 400);
  }

  try {
    const result = await db.query(
      `INSERT INTO users (email, name, usn, mode_pref, byok_json)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET name = excluded.name`,
      [email, name, usn || null, mode_pref || "student", byok_json || null]
    );

    return c.json({ user: result.rows[0] }, 201);
  } catch (e) {
    return c.json({ error: "Failed to create user" }, 500);
  }
});

usersRouter.put("/:id", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = c.req.param("id");
  const body = await c.req.json();

  const result = await db.query(
    "UPDATE users SET email = ?, name = ?, mode_pref = ?, byok_json = ? WHERE id = ?",
    [body.email, body.name, body.mode_pref, body.byok_json, id]
  );

  return c.json({ updated: result.rows.length > 0 });
});

usersRouter.delete("/:id", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = c.req.param("id");

  const result = await db.query("DELETE FROM users WHERE id = ?", [id]);
  return c.json({ deleted: result.rows.length > 0 });
});