import type { Database } from "../gates";

export const ROLLOVER_CAP = 25_000;
export const DAILY_CAP = 10_000; // free-plan default
export const MAX_DAILY_CAP = 300_000; // highest paid plan

export async function ensureQuotaDay(db: Database, userId: number, day: string) {
  await db.query(
    `INSERT OR IGNORE INTO daily_quotas
       (user_id, day_utc, tokens_used, tokens_remaining, rollover_tokens, tokens_saved_total)
     SELECT id, ?, 0, MAX(0, MIN(COALESCE(token_limit, ?), ?)),
       COALESCE((SELECT MIN(MAX(?, COALESCE(users.token_limit, 10000) * 5 / 2), rollover_tokens + tokens_remaining)
                 FROM daily_quotas WHERE user_id = users.id AND day_utc < ?
                 ORDER BY day_utc DESC LIMIT 1), 0),
       COALESCE((SELECT tokens_saved_total FROM daily_quotas WHERE user_id = users.id AND day_utc < ?
                 ORDER BY day_utc DESC LIMIT 1), 0)
     FROM users WHERE id = ?`,
    [day, DAILY_CAP, MAX_DAILY_CAP, ROLLOVER_CAP, day, day, userId],
  );
}

export async function recordSavings(db: Database, userId: number, estimate: number) {
  const day = new Date().toISOString().slice(0, 10);
  await ensureQuotaDay(db, userId, day);
  await db.query("UPDATE daily_quotas SET tokens_saved_total = tokens_saved_total + ? WHERE user_id = ? AND day_utc = ?", [estimate, userId, day]);
}

export async function recordBYOKUsage(db: Database, userId: number, provider: string, tokens: number) {
  if (!Number.isSafeInteger(tokens) || tokens < 0) return;
  await db.query("INSERT INTO byok_usage_logs (id, user_id, provider, tokens_estimated) VALUES (?, ?, ?, ?)",
    [crypto.randomUUID(), String(userId), provider, tokens]);
}
