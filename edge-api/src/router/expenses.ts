/**
 * Expenses Router - UPI/SMS parser and split-bill calculator (Gate 2)
 */

import { Hono } from "hono";
import type { Context } from "hono";
import type { Database } from "../gates/index";

export const expensesRouter = new Hono();

expensesRouter.get("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const userId = c.req.query("userId") || "1";

  const result = await db.query(
    "SELECT * FROM expenses WHERE user_id = ? ORDER BY tx_date DESC",
    [Number(userId)]
  );

  return c.json({ expenses: result.rows });
});

expensesRouter.get("/parser", async (c: Context) => {
  const db = c.env.DB as Database;
  const text = c.req.query("text") || "";

  if (!text) {
    return c.json({ error: "text required" }, 400);
  }

  // Parse expense using deterministic algorithms (Gate 2 - 0 tokens)
  const amountPattern = /(?:Rs\.?|INR|\b)\s?(\d{3,}(?:\.\d{2})?)/i;
  const amountMatch = text.match(amountPattern);
  const amount = amountMatch ? parseInt(amountMatch[1]) : 0;

  const categories = ["food", "fuel", "travel", "shop", "bill", "rent", "mobile", "netflix", "swiggy", "zomato", "amazon", "flipkart"];
  const category = categories.find((cat) => text.toLowerCase().includes(cat)) || "misc";

  const merchantPattern = /(?:at\s+|from\s+|paid\s+to\s+|for\s+)([a-zA-Z0-9\s]+?)(?:,|\.|$)/i;
  const merchantMatch = text.match(merchantPattern);
  const merchant = merchantMatch ? merchantMatch[1].trim() : "unknown";

  return c.json({
    amount,
    category,
    merchant,
    date: new Date().toISOString().split("T")[0],
    raw_text: text,
  });
});

expensesRouter.get("/settle", async (c: Context) => {
  const db = c.env.DB as Database;
  const expenseId = c.req.query("expenseId");

  if (!expenseId) {
    return c.json({ error: "expenseId required" }, 400);
  }

  // Calculate split-bill (Gate 2 - deterministic)
  const result = await db.query(
    "SELECT * FROM expenses WHERE id = ?",
    [expenseId]
  );

  if (result.rows.length === 0) {
    return c.json({ error: "Expense not found" }, 404);
  }

  const expense = result.rows[0];

  // Simple half-split for 2 people, proportional for more
  const participants = (expense.shared_with || "1,2").split(",").map(Number);
  const shareAmount = expense.amount / participants.length;

  return c.json({
    expense,
    participants: participants.length,
    amount_per_person: shareAmount,
    settlements: participants.map((p: number, i: number) => ({
      person_id: i === 0 ? "payer" : p,
      amount: i === 0 ? 0 : shareAmount,
    })),
  });
});

expensesRouter.post("/", async (c: Context) => {
  const db = c.env.DB as Database;
  const body = await c.req.json();

  const result = await db.query(
    `INSERT INTO expenses
     (user_id, amount, category, merchant, note, shared_with)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      body.userId || 1,
      body.amount,
      body.category || "misc",
      body.merchant,
      body.note,
      body.sharedWith,
    ]
  );

  const row = result.rows[result.rows.length - 1];
  return c.json({ expense: row }, 201);
});