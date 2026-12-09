/**
 * Kortexa Gates - All 6 Gates Implementation
 */

import { CompressorGate } from "./compressor";
import { DeterministicGate } from "./deterministic";
import { CacheGate } from "./tursoCache";
import { WorkflowsGate } from "./workflows";
import { RateLimitGate } from "./rateLimit";
import { FreeLLMRouter } from "./freeLLMRouter";
import type { Context } from "hono";

// Global gate instances
let compressor: CompressorGate;
let deterministic: DeterministicGate;
let cache: CacheGate;
let workflows: WorkflowsGate;
let rateLimit: RateLimitGate;
let llmRouter: FreeLLMRouter;

// Gate configuration
export interface GatesContext {
  compressor: CompressorGate;
  deterministic: DeterministicGate;
  cache: CacheGate;
  workflows: WorkflowsGate;
  rateLimit: RateLimitGate;
  llmRouter: FreeLLMRouter;
}

export interface Database {
  query: (sql: string, params?: any[]) => Promise<{ rows: any[] }>;
  exec?: (sql: string) => Promise<void>;
}

/**
 * Initialize all gates with database connection
 */
export async function initializeGates(db: Database, c: Context) {
  compressor = new CompressorGate();
  deterministic = new DeterministicGate();
  // Extract cache config from context env vars, default if not set
  const env = c.env as Record<string, unknown> | undefined;
  const cacheConfig: { ttlSeconds?: number; prefix?: string; staleWhileRevalidate?: boolean } = {};
  if (env?.CACHE_TTL_SECONDS) cacheConfig.ttlSeconds = Number(env.CACHE_TTL_SECONDS);
  if (env?.CACHE_PREFIX) cacheConfig.prefix = String(env.CACHE_PREFIX);
  if (env?.CACHE_STALE_WHILE_REVALIDATE !== undefined) cacheConfig.staleWhileRevalidate = String(env.CACHE_STALE_WHILE_REVALIDATE) === "true";
  cache = new CacheGate(db, cacheConfig);
  workflows = new WorkflowsGate(db, cache);
  rateLimit = new RateLimitGate(db, c);
  llmRouter = new FreeLLMRouter(c, rateLimit);

  // Store gates in context for access in routes
  c.set("gates", {
    compressor,
    deterministic,
    cache,
    workflows,
    rateLimit,
    llmRouter,
  } as GatesContext);
}

/**
 * Get gates from context
 */
export function getGates(c: Context): GatesContext | null {
  return c.get("gates") || null;
}