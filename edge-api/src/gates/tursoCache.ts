/**
 * Gate 3: Turso Cache Gate - Canonical Turso lookup with SHA-256 hash caching
 * 0 tokens on hit, sub-query stitching on miss
 * Verified campus caching for peer sharing
 */

export interface CacheSearchResult {
  hit: boolean;
  cache_key: string;
  pipe_payload: string;
  expires_at?: string;
}

export interface CampusCacheEntry {
  id: number;
  cache_key: string;
  mode: string;
  topic: string;
  question_norm: string;
  pipe_payload: string;
  verified_count: number;
  student_usn?: string;
  cache_type: string;
  created_at: string;
}

export interface TursoCacheGateConfig {
  ttlSeconds?: number;
  prefix?: string;
  staleWhileRevalidate?: boolean;
  maxVerifiedCount?: number;
}

export const defaultTursoCacheGateConfig: TursoCacheGateConfig = {
  ttlSeconds: 86400, // 24 hours
  prefix: "kortexa:",
  staleWhileRevalidate: true,
  maxVerifiedCount: 0, // Unlimited by default
};

// Database interface for Turso/libSQL
export interface Database {
  query: (sql: string, params?: any[]) => Promise<{ rows: any[] }>;
  exec?: (sql: string) => Promise<void>;
}

export class CacheGate {
  private db: Database;
  private config: TursoCacheGateConfig;

  // In-memory LRU for hot paths (within request scope)
  private lruCache: Map<string, CacheSearchResult>;

  constructor(db: Database, opts?: TursoCacheGateConfig) {
    this.db = db;
    this.config = { ...defaultTursoCacheGateConfig, ...opts };
    this.lruCache = new Map();
  }

  /**
   * Check if user has BYOK enabled
   */
  private async hasBYOK(userId: number): Promise<boolean> {
    const result = await this.db.query(
      "SELECT byok_json FROM users WHERE id = ?",
      [userId]
    );
    return Boolean(result.rows[0]?.byok_json);
  }

  /**
   * Generate SHA-256 hash for cache key
   */
  private async generateSHA256(input: string): Promise<string> {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(input),
    );
    return Array.from(new Uint8Array(digest), byte =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  }

  /**
   * Normalize question for consistent caching
   */
  private normalizeQuestion(question: string): string {
    if (/`|\n(?:context|notes|syllabus|document|extracted pdf text|source text|source notes|web snippets)\s*:/i.test(question)) return question.trim();
    return question
      .toLowerCase()
      .trim()
      .replace(/\b(?:please|kindly|can you|could you|would you|what is|what's|explain|tell me)\b/g, " ")
      .replace(/^(?:(?:please|kindly)\s+)?(?:(?:can|could|would)\s+you\s+)?(?:(?:please|kindly)\s+)?(?:(?:solve|calculate|compute|answer)\s*[:,-]?\s*)/, "")
      .replace(/\s*([+\-*/%^=])\s*/g, "$1")
      .replace(/[.!?]+$/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  private canonicalKeyText(normalized: string): string {
    // Keyword sorting is safe for topic labels, but changes ordered questions,
    // code, constraints and source/target relationships.
    return /^(?:(?:dbms|sql|database|normalization|normal|forms?|bcnf|[1-5]nf) ){1,4}(?:dbms|sql|database|normalization|normal|forms?|bcnf|[1-5]nf)$/.test(normalized)
      ? normalized.split(" ").sort().join(" ")
      : normalized;
  }

  /** Personal, numerical, and account-specific prompts must never share answers across users. */
  private isPersonalizedQuestion(question: string): boolean {
    return /\b(?:i|me|my|mine|we|us|our|you|your|yours|attendance|bunk|cgpa|sgpa|gpa|grade|marks|score|schedule|reminder|expense|upi|bill|calendar|email|phone|account|profile|today|tomorrow|next week|my class|my course)\b/i.test(question) ||
      /\b(?:context|notes|syllabus|document|extracted pdf text|source text|source notes|web snippets)\s*:/i.test(question) ||
      /\b\d+(?:\.\d+)?\b/.test(question) ||
      /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(question);
  }

  private getTopic(question: string): string {
    if (/\b(attendance|bunk|classes attended)\b/.test(question)) return "attendance";
    if (/\b(cgpa|sgpa|gpa|grade point)\b/.test(question)) return "cgpa";
    if (/\b(expense|upi|receipt|budget|bill|payment|money)\b/.test(question)) return "money";
    if (/\b(math|calculate|equation|formula|integral|derivative)\b/.test(question)) return "math";
    if (/\b(study|exam|syllabus|flashcard|revision|subject)\b/.test(question)) return "study";
    if (/\b(career|resume|interview|job|internship)\b/.test(question)) return "career";
    if (/\b(code|debug|function|program|typescript|python|javascript)\b/.test(question)) return "code";
    return "general";
  }

  private getIntent(question: string): string {
    if (/\b(compare|difference|versus|vs)\b/.test(question)) return "compare";
    if (/\b(calculate|compute|solve|find|how many)\b/.test(question)) return "calculate";
    if (/\b(how to|steps|procedure|method)\b/.test(question)) return "procedure";
    if (/\b(explain|define|meaning|what is|who is)\b/.test(question)) return "explain";
    if (/\b(summarize|summary|brief)\b/.test(question)) return "summary";
    return "general";
  }

  private getSimilarity(left: string, right: string): number {
    if (/\b(?:not|without|only|except|never|no|versus|vs|before|after|from)\b/.test(left + " " + right)) return 0;
    const stopWords = new Set([
      "a", "an", "and", "are", "as", "at", "be", "by", "for", "from",
      "how", "i", "in", "is", "it", "me", "of", "on", "or", "the", "to",
      "what", "with", "you",
    ]);
    const words = (value: string) => new Set(
      value.match(/[a-z0-9]+/g)?.filter(word => word.length > 1 && !stopWords.has(word)) || [],
    );
    const leftWords = words(left);
    const rightWords = words(right);
    if (leftWords.size < 3 || rightWords.size < 3) return 0;

    const intersection = [...leftWords].filter(word => rightWords.has(word)).length;
    const union = new Set([...leftWords, ...rightWords]).size;
    return union > 0 ? intersection / union : 0;
  }

  /**
   * Lookup in cache (Gate 3 - 0 tokens on hit)
   */
  async lookup(userId: number, question: string, context: {
    topic?: string;
    mode?: string;
    cacheType?: string;
    isBYOK?: boolean;
  } = {}): Promise<CacheSearchResult> {
    // Skip cache if BYOK enabled
    const hasBYOK = context.isBYOK ?? await this.hasBYOK(userId);
    if (hasBYOK) {
      return { hit: false, cache_key: "", pipe_payload: "" };
    }

    const normalized = this.normalizeQuestion(question);
    const prefix = this.config.prefix || defaultTursoCacheGateConfig.prefix || "";
    const mode = context.mode || "student";
    const scope = `user:${userId}`;
    const isCacheKey = question.startsWith(prefix) &&
      /^[a-f0-9]{64}$/i.test(question.slice(prefix.length));
    const cacheKey = isCacheKey
      ? question
      : prefix + await this.generateSHA256(`${mode}\n${scope}\n${this.canonicalKeyText(normalized)}`);

    // Check LRU first
    const lruResult = this.lruCache.get(cacheKey);
    if (lruResult) {
      return lruResult;
    }

    let privateHit: CacheSearchResult | undefined;
    try {
      const legacyKey = prefix + await this.generateSHA256(`${mode}\n${scope}\n${normalized}`);
      const result = await this.db.query(
        `SELECT cache_key, mode, question_norm, pipe_payload, expires_at, verified_count
         FROM campus_cache
         WHERE cache_key IN (?, ?) AND (expires_at IS NULL OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
         ORDER BY verified_count DESC`,
        [cacheKey, isCacheKey ? cacheKey : legacyKey],
      );

      const entry = result.rows[0];
      const ownsEntry = entry && (!isCacheKey || await Promise.all(
        [entry.question_norm, this.canonicalKeyText(entry.question_norm)].map(value =>
          this.generateSHA256(`${entry.mode}\n${scope}\n${value}`)),
      ).then(digests => digests.some(digest => prefix + digest === cacheKey)));
      const isSharedEntry = entry && isCacheKey && Number(entry.verified_count) >= 1 &&
        !this.isPersonalizedQuestion(entry.question_norm) &&
        prefix + await this.generateSHA256(`${entry.mode}\nshared\n${this.canonicalKeyText(entry.question_norm)}`) === cacheKey;
      if (ownsEntry || isSharedEntry) {
        const cacheResult: CacheSearchResult = {
          hit: true,
          cache_key: entry.cache_key,
          pipe_payload: entry.pipe_payload,
          expires_at: entry.expires_at || undefined,
        };

        if (isCacheKey || Number(entry.verified_count) >= 1 || this.isPersonalizedQuestion(normalized)) {
          if (this.lruCache.size >= 100) {
            const oldest = this.lruCache.keys().next().value;
            if (oldest !== undefined) this.lruCache.delete(oldest);
          }
          this.lruCache.set(cacheKey, cacheResult);
          return cacheResult;
        }
        privateHit = cacheResult;
      }

      // Only verified generic answers may cross user boundaries. The current
      // schema has no campus/course key, so do not claim that scope here.
      if (!isCacheKey && !this.isPersonalizedQuestion(normalized)) {
        const sharedKey = prefix + await this.generateSHA256(`${mode}\nshared\n${this.canonicalKeyText(normalized)}`);
        const sharedResult = await this.db.query(
          `SELECT cache_key, pipe_payload, expires_at
           FROM campus_cache WHERE cache_key = ? AND verified_count >= 1
             AND (expires_at IS NULL OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
          [sharedKey],
        );
        if (sharedResult.rows.length > 0) {
          const entry = sharedResult.rows[0];
          return { hit: true, cache_key: String(entry.cache_key), pipe_payload: String(entry.pipe_payload || ""), expires_at: entry.expires_at || undefined };
        }
      }

      const topic = context.topic || this.getTopic(normalized);
      if (!isCacheKey && topic !== "general" && !this.isPersonalizedQuestion(normalized)) {
        const candidates = await this.db.query(
          `SELECT cache_key, question_norm, pipe_payload, expires_at, verified_count
           FROM campus_cache
           WHERE mode = ? AND topic = ? AND verified_count >= 1
             AND (expires_at IS NULL OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
           ORDER BY verified_count DESC, created_at DESC
           LIMIT 50`,
          [mode, topic],
        );
        const intent = this.getIntent(normalized);
        const sharedCandidates = await Promise.all(candidates.rows.map(async entry => {
          const candidateQuestion = String(entry.question_norm || "");
          const expectedSharedKey = prefix + await this.generateSHA256(`${mode}\nshared\n${this.canonicalKeyText(candidateQuestion)}`);
          return { entry, isShared: String(entry.cache_key) === expectedSharedKey };
        }));
        const matches = sharedCandidates
          .filter(candidate => candidate.isShared)
          .map(({ entry }) => entry)
          .filter(entry => this.getIntent(String(entry.question_norm || "")) === intent)
          .map(entry => ({
            entry,
            score: this.getSimilarity(normalized, String(entry.question_norm || "")),
          }))
          .filter(match => match.score >= 0.85)
          .sort((left, right) => right.score - left.score);
        const best = matches[0];
        if (best && (!matches[1] || best.score - matches[1].score >= 0.05)) {
          return {
            hit: true,
            cache_key: String(best.entry.cache_key),
            pipe_payload: String(best.entry.pipe_payload || ""),
            expires_at: best.entry.expires_at || undefined,
          };
        }
      }
    } catch (e) {
      console.error("Cache lookup failed (campus_cache query):", e);
    }

    return privateHit ?? { hit: false, cache_key: cacheKey, pipe_payload: "" };
  }

  /**
   * Store result in cache (for verified answers)
   */
  async store(entry: {
    userId: number;
    question: string;
    pipePayload: string;
    topic?: string;
    mode?: string;
    cacheType?: string;
    verifiedByUsn?: string;
  }): Promise<string> {
    const normalized = this.normalizeQuestion(entry.question);
    const prefix = this.config.prefix || defaultTursoCacheGateConfig.prefix || "";
    const mode = entry.mode || "student";
    const scope = `user:${entry.userId}`;
    const cacheKey = prefix + await this.generateSHA256(`${mode}\n${scope}\n${this.canonicalKeyText(normalized)}`);

    try {
      await this.db.query(
        `INSERT INTO campus_cache
         (cache_key, mode, topic, question_norm, pipe_payload, verified_count, student_usn, cache_type, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(cache_key) DO UPDATE SET
           pipe_payload = excluded.pipe_payload,
           verified_count = MAX(campus_cache.verified_count, excluded.verified_count),
           student_usn = COALESCE(campus_cache.student_usn, excluded.student_usn),
           created_at = datetime('now')`,
        [
          cacheKey,
          mode,
          entry.topic || this.getTopic(normalized),
          normalized,
          entry.pipePayload,
          entry.verifiedByUsn ? 1 : 0,
          entry.verifiedByUsn || null,
          entry.cacheType || 'static',
        ]
      );

      // Update LRU
      this.lruCache.set(cacheKey, {
        hit: true,
        cache_key: cacheKey,
        pipe_payload: entry.pipePayload,
      });
    } catch (e) {
      console.error("Cache store error:", e);
    }

    return cacheKey;
  }

  /**
   * Increment verified count for a cached answer
   */
  async incrementVerifiedCount(cacheKey: string, usn?: string, share = false): Promise<void> {
    try {
      await this.db.query(
        `UPDATE campus_cache
         SET verified_count = MAX(verified_count, 1),
             student_usn = ?
         WHERE cache_key = ?`,
        [usn, cacheKey]
      );
      if (!share) return;
      const verified = await this.db.query(
        `SELECT mode, topic, question_norm, pipe_payload, verified_count, expires_at, cache_type
         FROM campus_cache WHERE cache_key = ?`,
        [cacheKey],
      );
      const row = verified.rows[0];
      if (row && Number(row.verified_count) >= 1 && !this.isPersonalizedQuestion(String(row.question_norm || ""))) {
        const mode = String(row.mode || "student");
        const normalized = String(row.question_norm || "");
        const prefix = this.config.prefix || defaultTursoCacheGateConfig.prefix || "";
        const sharedKey = prefix + await this.generateSHA256(`${mode}\nshared\n${this.canonicalKeyText(normalized)}`);
        await this.db.query(
          `INSERT INTO campus_cache
           (cache_key, mode, topic, question_norm, pipe_payload, verified_count, student_usn, cache_type, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(cache_key) DO UPDATE SET
             pipe_payload = excluded.pipe_payload,
             verified_count = MAX(campus_cache.verified_count, excluded.verified_count),
             student_usn = COALESCE(campus_cache.student_usn, excluded.student_usn),
             created_at = datetime('now')`,
          [sharedKey, mode, row.topic, normalized, row.pipe_payload, row.verified_count, usn || null, row.cache_type, row.expires_at || null],
        );
      }
    } catch (e) {
      console.error("Cache verify increment error:", e);
    }
  }

  /**
   * Sub-query stitching - merge multiple cache results
   */
  async stitchResults(cacheKeys: string[]): Promise<{
    stitchedPayload: string;
    hasPartialHit: boolean;
  }> {
    const results: string[] = [];
    let hasPartialHit = false;

    for (const key of cacheKeys) {
      const prefix = this.config.prefix || defaultTursoCacheGateConfig.prefix || "";
      const cacheKey = key.startsWith(prefix)
        ? key
        : prefix + key;

      const result = await this.db.query(
        "SELECT pipe_payload FROM campus_cache WHERE cache_key = ?",
        [cacheKey]
      );

      if (result.rows.length > 0) {
        results.push(result.rows[0].pipe_payload);
        hasPartialHit = true;
      }
    }

    return {
      stitchedPayload: results.join("\n\n"),
      hasPartialHit,
    };
  }

  /**
   * Get cache statistics for user
   */
  async getUserStats(userId: number): Promise<{
    totalCached: number;
    verifiedCount: number;
  }> {
    try {
      const result = await this.db.query(
        `SELECT COUNT(*) as total, SUM(verified_count) as verified
         FROM campus_cache c
         WHERE c.user_id = u.id
         AND u.id = ?`,
        [userId]
      );

      const row = result.rows[0];
      return {
        totalCached: row?.total || 0,
        verifiedCount: row?.verified || 0,
      };
    } catch (e) {
      console.error("Cache stats error:", e);
      return { totalCached: 0, verifiedCount: 0 };
    }
  }

  /**
   * Get a cached value by key
   */
  async get(cacheKey: string): Promise<string | null> {
    try {
      const result = await this.db.query(
        "SELECT pipe_payload FROM campus_cache WHERE cache_key = ?",
        [cacheKey]
      );
      if (result.rows.length > 0) {
        return result.rows[0].pipe_payload;
      }
    } catch (e) {
      console.error("Cache get error:", e);
    }
    return null;
  }

  /**
   * Check if user has BYOK enabled
   */
  async userHasBYOK(userId: number): Promise<boolean> {
    try {
      const result = await this.db.query(
        "SELECT byok_json FROM users WHERE id = ?",
        [userId]
      );
      if (result.rows.length > 0) {
        const byok = result.rows[0].byok_json;
        return !!byok;
      }
    } catch (e) {
      console.error("BYOK check error:", e);
    }
    return false;
  }
}
