/**
 * Rate Limit Gate - Track RPM/TPM limits and handle rate limiting
 * Works with FreeLLMRouter to provide clean burst handling
 */

import type { Context } from "hono";
import { ensureQuotaDay } from "../middleware/quota";
type Database = {
  query: (sql: string, params?: any[]) => Promise<{ rows: any[] }>;
};

export interface RateLimitStatus {
  rpm_limit: number;
  rpm_used: number;
  rpm_remaining: number;
  tpm_limit: number;
  tpm_used: number;
  tpm_remaining: number;
  rpd_limit: number;
  rpd_used: number;
  rpd_remaining: number;
  tpd_limit: number;
  tpd_used: number;
  tpd_remaining: number;
  rollover_tokens?: number;
  tokens_saved_total?: number;
  locked: boolean;
  available: boolean;
  cooldown_until?: string;
  retry_after?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetIn?: number;
  headers: Record<string, string>;
}

export interface RateLimitOptions {
  rpm?: number; // Requests per minute
  tpm?: number; // Tokens per minute
  rpd?: number; // Requests per day
  tpd?: number; // Tokens per day
}

const DAILY_TOKEN_CAP = 300_000; // platform ceiling; each user's plan sets users.token_limit

export class RateLimitGate {
  private db: Database;
  private c: Context;

  // In-memory window tracking (per request)
  private requestWindow: Map<string, { count: number; timestamp: number }>;

  constructor(db: Database, c: Context) {
    this.db = db;
    this.c = c;
    this.requestWindow = new Map();
  }

  /**
   * Check and update rate limits
   */
  async checkRateLimit(
    userId: number,
    options: RateLimitOptions = {}
  ): Promise<RateLimitResult> {
    const now = Date.now();
    const minuteAgo = now - 60000;
    const dayStart = new Date().toISOString().split("T")[0];

    // Get user settings
    try {
      const userResult = await this.db.query(
        "SELECT rpm_limit, tpm_limit, token_limit FROM users WHERE id = ?",
        [userId]
      );

      if (userResult.rows.length === 0) {
        return {
          allowed: false,
          remaining: 0,
          headers: { "x-ratelimit-error": "User not found" },
        };
      }

      const user = userResult.rows[0];

      // Update daily quota if new day
      await this.ensureDailyQuota(userId, dayStart);

      // Check daily quota
      const dailyResult = await this.db.query(
        "SELECT tokens_used, tokens_remaining, rollover_tokens, tokens_saved_total, last_llm_at FROM daily_quotas WHERE user_id = ? AND day_utc = ?",
        [userId, dayStart]
      );

      const dailyQuota = dailyResult.rows[0] || {
        tokens_used: 0,
        tokens_remaining: user.token_limit || 10000,
        last_llm_at: null
      };

      // Check cooldown
      if (dailyQuota.last_llm_at) {
        const lastLlm = new Date(dailyQuota.last_llm_at);
        const cooldownEnd = new Date(lastLlm.getTime() + 3000); // 3 second cooldown

        if (now < cooldownEnd.getTime()) {
          const retryAfter = Math.ceil((cooldownEnd.getTime() - now) / 1000);
          return {
            allowed: false,
            remaining: 0,
            resetIn: retryAfter,
            headers: {
              "x-ratelimit-remaining-rpm": "0",
              "x-ratelimit-remaining-tpm": "0",
              "x-ratelimit-reset": Math.ceil(cooldownEnd.getTime() / 1000).toString(),
              "Retry-After": retryAfter.toString(),
            },
          };
        }
      }

      // Calculate remaining
      const rpmLimit = options.rpm || user.rpm_limit || 60;
      const tpmLimit = options.tpm || user.tpm_limit || 30000;
      const rpdLimit = options.rpd || 100000;
      const tpdLimit = options.tpd || dailyQuota.tokens_used + dailyQuota.tokens_remaining + Number(dailyQuota.rollover_tokens || 0);

      const rpdUsed = Math.floor(now / 60000); // Minutes since epoch / 60
      const rpmUsed = Math.max(0, this.requestWindow.get(`rpm:${userId}`)?.count || 0);
      const tpmUsed = dailyQuota.tokens_used;

      const rpmRemaining = Math.max(0, rpmLimit - rpmUsed);
      const tpmRemaining = Math.max(0, tpmLimit - tpmUsed);
      const rpdRemaining = Math.max(0, rpdLimit - rpdUsed);
      const tpdRemaining = Math.max(0, tpdLimit - dailyQuota.tokens_used);

      // Update request window
      this.updateRequestWindow(userId, now, rpmLimit, tpmLimit);

      // Return headers for client
      const headers: Record<string, string> = {
        "x-ratelimit-remaining-rpm": rpmRemaining.toString(),
        "x-ratelimit-remaining-tpm": tpmRemaining.toString(),
        "x-ratelimit-remaining-rpd": rpdRemaining.toString(),
        "x-ratelimit-remaining-tpd": tpdRemaining.toString(),
      };

      if (tpmRemaining < 0 || rpmRemaining < 0) {
        headers["Retry-After"] = "1";
        return {
          allowed: false,
          remaining: Math.max(0, tpmRemaining),
          headers,
        };
      }

      return {
        allowed: true,
        remaining: tpmRemaining,
        headers,
      };
    } catch (e) {
      console.error("Rate limit check error:", e);
      // On error, allow the request
      return {
        allowed: true,
        remaining: 10000,
        headers: { "x-ratelimit-error": "service_unavailable" },
      };
    }
  }

  /** Start a novel provider request without reserving estimated tokens. */
  async markNovelLLMRequest(userId: number, cooldownMs = 3000): Promise<boolean> {
    const dayStart = new Date().toISOString().split("T")[0];
    try {
      await this.ensureDailyQuota(userId, dayStart);
      const result = await this.db.query(
        `UPDATE daily_quotas SET last_llm_at = datetime('now')
         WHERE user_id = ? AND day_utc = ?
           AND (last_llm_at IS NULL OR last_llm_at <= datetime('now', ?))
         RETURNING user_id`,
        [userId, dayStart, `-${Math.ceil(cooldownMs / 1000)} seconds`],
      );
      return result.rows.length > 0;
    } catch (error) {
      console.error("Novel LLM cooldown check failed:", error);
      // A quota database outage must not turn a recoverable provider request into a crash.
      return true;
    }
  }

  /** Count only a valid provider-reported usage.total_tokens value. */
  async recordReportedUsage(userId: number, tokens: number, isBYOK = false): Promise<boolean> {
    if (isBYOK) return true;
    if (!Number.isSafeInteger(tokens) || tokens < 0) return false;
    const dayStart = new Date().toISOString().split("T")[0];
    try {
      await this.ensureDailyQuota(userId, dayStart);
      await this.db.query(
        `UPDATE daily_quotas
         SET tokens_used = tokens_used + ?,
             rollover_tokens = MAX(0, rollover_tokens - MAX(0, ? - tokens_remaining)),
             tokens_remaining = MAX(0, tokens_remaining - ?)
         WHERE user_id = ? AND day_utc = ?`,
        [tokens, tokens, tokens, userId, dayStart],
      );
      return true;
    } catch (error) {
      console.error("Reported token usage could not be recorded:", error);
      return false;
    }
  }

  async refundTokens(userId: number, tokens: number, isBYOK: boolean = false): Promise<boolean> {
    if (isBYOK || tokens === 0) {
      return true;
    }
    if (!Number.isSafeInteger(tokens) || tokens < 0) {
      return false;
    }

    const dayStart = new Date().toISOString().split("T")[0];
    try {
      await this.ensureDailyQuota(userId, dayStart);
      await this.db.query(
        `UPDATE daily_quotas
         SET tokens_used = MAX(0, tokens_used - ?),
             tokens_remaining = MIN(
               MAX(
                 0,
                 MIN(COALESCE((SELECT token_limit FROM users WHERE id = ?), 10000), 300000)
                   - MAX(0, tokens_used - ?)
               ),
               tokens_remaining + ?
             )
         WHERE user_id = ? AND day_utc = ?`,
        [tokens, userId, tokens, tokens, userId, dayStart]
      );
      return true;
    } catch (e) {
      console.error("Token refund error:", e);
      return false;
    }
  }

  /** Replace a provisional reservation with the provider's reported total usage. */
  async settleTokens(userId: number, reserved: number, actual: number, isBYOK: boolean = false): Promise<boolean> {
    if (isBYOK) return true;
    if (!Number.isSafeInteger(reserved) || reserved < 0 || !Number.isSafeInteger(actual) || actual < 0) {
      return false;
    }

    const dayStart = new Date().toISOString().split("T")[0];
    const adjustment = actual - reserved;
    try {
      await this.ensureDailyQuota(userId, dayStart);
      await this.db.query(
        `UPDATE daily_quotas
         SET tokens_used = MAX(0, tokens_used + ?),
             tokens_remaining = MAX(
               0,
               MIN(
                 MAX(0, MIN(COALESCE((SELECT token_limit FROM users WHERE id = ?), 10000), ?) - MAX(0, tokens_used + ?)),
                 tokens_remaining - ?
               )
             )
         WHERE user_id = ? AND day_utc = ?`,
        [adjustment, userId, DAILY_TOKEN_CAP, adjustment, adjustment, userId, dayStart],
      );
      return true;
    } catch (e) {
      console.error("Token reservation settlement error:", e);
      return false;
    }
  }

  /**
   * Get current rate limit status
   */
  async getStatus(userId: number): Promise<RateLimitStatus> {
    const now = Date.now();
    const dayStart = new Date().toISOString().split("T")[0];

    try {
      // Ensure daily quota exists
      await this.ensureDailyQuota(userId, dayStart);

      const dailyResult = await this.db.query(
        "SELECT tokens_used, tokens_remaining, rollover_tokens, tokens_saved_total, last_llm_at FROM daily_quotas WHERE user_id = ? AND day_utc = ?",
        [userId, dayStart]
      );

      const dailyQuota = dailyResult.rows[0] || {
        tokens_used: 0,
        tokens_remaining: 10000,
        last_llm_at: null
      };
      const userLimitResult = await this.db.query("SELECT token_limit FROM users WHERE id = ?", [userId]);
      const configuredLimit = Number(userLimitResult.rows[0]?.token_limit ?? DAILY_TOKEN_CAP);
      const dailyTokenLimit = Math.max(0, Math.min(
        Number.isFinite(configuredLimit) ? configuredLimit : DAILY_TOKEN_CAP,
        DAILY_TOKEN_CAP,
      ));
      const dailyRemaining = Math.max(0, Math.min(Number(dailyQuota.tokens_remaining) || 0, dailyTokenLimit));

      const rpmUsed = this.requestWindow.get(`rpm:${userId}`)?.count || 0;
      const rpdUsed = Math.floor(now / 60000);

      let cooldownUntil: string | undefined;
      let locked = false;

      if (dailyQuota.last_llm_at) {
        const lastLlm = new Date(dailyQuota.last_llm_at);
        const cooldownEnd = new Date(lastLlm.getTime() + 3000);

        if (now < cooldownEnd.getTime()) {
          locked = true;
          cooldownUntil = cooldownEnd.toISOString();
        }
      }

      return {
        rpm_limit: 60,
        rpm_used: rpmUsed,
        rpm_remaining: 60 - rpmUsed,
        tpm_limit: dailyTokenLimit,
        tpm_used: dailyQuota.tokens_used,
        tpm_remaining: dailyRemaining,
        rpd_limit: 100000,
        rpd_used: rpdUsed,
        rpd_remaining: 100000 - rpdUsed,
        tpd_limit: dailyTokenLimit,
        tpd_used: dailyQuota.tokens_used,
        tpd_remaining: dailyRemaining + Number(dailyQuota.rollover_tokens || 0),
        rollover_tokens: Number(dailyQuota.rollover_tokens || 0),
        tokens_saved_total: Number(dailyQuota.tokens_saved_total || 0),
        locked,
        available: true,
        cooldown_until: cooldownUntil,
      };
    } catch (e) {
      console.error("Status check error:", e);
      return {
        rpm_limit: 60,
        rpm_used: 60,
        rpm_remaining: 0,
        tpm_limit: 0,
        tpm_used: 0,
        tpm_remaining: 0,
        rpd_limit: 0,
        rpd_used: 0,
        rpd_remaining: 0,
        tpd_limit: 10000,
        tpd_used: 10000,
        tpd_remaining: 0,
        locked: true,
        available: false,
      };
    }
  }

  /**
   * Ensure daily quota record exists
   */
  private async ensureDailyQuota(userId: number, dayUtc: string): Promise<void> {
    await ensureQuotaDay(this.db, userId, dayUtc);
  }

  /**
   * Update request window counter
   */
  private updateRequestWindow(
    userId: number,
    now: number,
    rpmLimit: number,
    tpmLimit: number
  ): void {
    const minuteAgo = now - 60000;

    for (const key of Array.from(this.requestWindow.keys())) {
      if (key.startsWith(`rpm:${userId}`)) {
        const entry = this.requestWindow.get(key);
        if (!entry || entry.timestamp < minuteAgo) {
          this.requestWindow.delete(key);
        }
      }
    }

    const key = `rpm:${userId}:${minuteAgo}`;
    this.requestWindow.set(key, { count: 1, timestamp: now });
  }

  /**
   * Reset all counters (for testing)
   */
  reset(): void {
    this.requestWindow.clear();
  }
}
