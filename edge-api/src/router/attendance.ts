/**
 * Attendance Router - 75% Attendance Guard calculator (Gate 2)
 */

import { Hono } from "hono";
import type { Context } from "hono";
import type { Database } from "../gates/index";

export const attendanceRouter = new Hono();

attendanceRouter.get("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId") || "1";

  const result = await db.query(
    "SELECT * FROM attendance_logs WHERE user_id = ? ORDER BY updated_at DESC",
    [Number(userId)]
  );

  return c.json({ attendance: result.rows });
});

attendanceRouter.get("/guard", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId") || "1";

  const result = await db.query(
    "SELECT * FROM attendance_logs WHERE user_id = ?",
    [Number(userId)]
  );

  const records = result.rows.map((r: any) => ({
    subject: r.subject,
    attended: r.attended,
    total: r.total_classes,
    target: r.target_pct,
  }));

  const totalAttended = records.reduce((sum: number, r: any) => sum + r.attended, 0);
  const totalClasses = records.reduce((sum: number, r: any) => sum + r.total, 0);

  const currentAtt = totalClasses > 0 ? (totalAttended / totalClasses) * 100 : 0;
  const target75 = totalClasses * 0.75 - totalAttended;
  const classesNeeded = Math.max(0, Math.ceil(target75));

  // Safe bunk calculation (can skip without affecting 80%+)
  const safeBunks = Math.max(0, Math.floor(
    (totalClasses * 0.8 - totalAttended) - (totalClasses - totalAttended)
  ));

  // Recovery calculation
  const wouldMeet75 = currentAtt >= 75;

  return c.json({
    current_attendance: currentAtt,
    would_meet_75: wouldMeet75,
    safe_bunk_days: safeBunks,
    classes_needed_to_attend: classesNeeded,
    target_met: wouldMeet75,
    records,
  });
});

attendanceRouter.post("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const body = await c.req.json();

  const result = await db.query(
    `INSERT INTO attendance_logs
     (user_id, subject, attended, total_classes, target_pct)
     VALUES (?, ?, ?, ?, ?)`,
    [
      body.userId || 1,
      body.subject,
      body.attended || 0,
      body.totalClasses || 0,
      body.targetPct || 75,
    ]
  );

  const row = result.rows[result.rows.length - 1];
  return c.json({ attendance: row }, 201);
});

attendanceRouter.put("/:id", async (c: Context) => {
  const db = c.env.DB as Database;
  const id = c.req.param("id");
  const body = await c.req.json();

  const result = await db.query(
    "UPDATE attendance_logs SET attended = ?, total_classes = ?, target_pct = ? WHERE id = ?",
    [body.attended, body.totalClasses, body.targetPct, id]
  );

  return c.json({ updated: result.rows.length > 0 });
});