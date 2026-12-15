import { byokTestRouter } from "./middleware/byokTest";
import { researchRouter } from "./research/router";
import { syncRouter } from "./sync/router";
/**
 * Kortexa Edge API - Main Entry Point
 * Ultra-low-token, ₹0-infrastructure AI Agent
 */

import { Hono } from "hono";
import { forgeRouter } from "./forge/router";
import { platform } from "./routes/platform";
import { kortexaRouter } from "./router/kortexaRouter";
import { initializeGates } from "./gates";
import { getOrCreateDatabaseUser, resolveSupabaseIdentity } from "./auth/session";
import type { Database } from "./gates";
import { adaptD1Database, type D1DatabaseBinding } from "./db/d1";
import { billingRouter, billingWebhook, requireFeature, planFor } from "./billing/router";
import { PLANS } from "./billing/plans";

type AppBindings = Record<string, unknown> & {
  DB: Database;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  MATH_OCR_URL?: string;
};

type D1Bindings = Omit<AppBindings, "DB"> & {
  DB: D1DatabaseBinding;
};

const app = new Hono<{ Bindings: AppBindings }>();

// Health remains public; application routes require a verified Supabase session.
app.use("*", async (c, next) => {
  if (c.req.path === "/health" || c.req.path === "/billing/webhook") {
    await next();
    return;
  }

  const env = c.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return c.json({ error: "Authentication is not configured" }, 503);
  }

  const authorization = c.req.header("authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return c.json({ error: "Authentication required" }, 401);
  }

  let identity;
  try {
    identity = await resolveSupabaseIdentity(token, env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
  } catch (error) {
    console.warn("[auth] Session verification unavailable", error instanceof Error ? error.message : "");
    return c.json({
      error: "The sign-in service is temporarily unreachable. Wait a moment and retry.",
      diagnostics: { code: "AUTH_SERVICE_UNAVAILABLE", retryable: true },
    }, 503);
  }
  if (!identity) {
    return c.json({ error: "Invalid or expired session" }, 401);
  }

  const userId = await getOrCreateDatabaseUser(env.DB, identity);
  if (!userId) {
    return c.json({ error: "This account cannot be linked to an existing profile" }, 409);
  }

  c.set("userId", userId);
  c.set("authUser", identity);
  const db = env.DB;
  await initializeGates(db, c);
  await next();
});

// Plan gating (server-side). Daily-metered features:
app.post("/billing/webhook", billingWebhook);
app.use("/images/generate", requireFeature("image_gen"));
app.use("/videos/generate", requireFeature("video_gen"));
app.use("/agent/stream", requireFeature("studio_forge"));
app.use("/plugins", async (c, next) => c.req.method === "POST" ? requireFeature("plugins")(c, next) : next());
// Count-limited features (Free gets one connector and one project in total):
const countGate = (feature: "connectors" | "projects", table: string) => async (c: any, next: () => Promise<void>) => {
  if (c.req.method !== "POST") return next();
  const limit = PLANS[await planFor(c)].limits[feature];
  if (limit !== Number.POSITIVE_INFINITY) {
    const { rows } = await (c.env.DB as Database).query(`SELECT count(*) AS n FROM ${table} WHERE user_id = ?`, [c.get("userId")]);
    if (Number(rows[0]?.n ?? 0) >= limit) return c.json({
      error: `Free includes ${limit} ${feature === "connectors" ? "connector" : "project"}. Upgrade to Pro for unlimited ${feature}.`,
      diagnostics: { code: "PLAN_REQUIRED", feature, limit, used: Number(rows[0]?.n ?? 0), upgradeTo: "pro", retryable: false },
    }, 402);
  }
  return next();
};
app.use("/mcp", countGate("connectors", "mcp_servers"));
app.use("/workspaces", countGate("projects", "workspaces"));
app.route("/billing", billingRouter);
app.route("/sync", syncRouter);
app.route("/byok/test", byokTestRouter);
app.use("/research", requireFeature("research"));
// Local App Bridge control is a Max feature.
app.use("/mcp/servers", requireFeature("agent_bridge"));
app.use("/mcp/servers/*", requireFeature("agent_bridge"));
app.route("/research", researchRouter);

// Health check endpoint (Gate 0 - no tokens)
app.get("/health", (c) => c.json({ status: "ok", service: "kortexa-edge-api", version: "2.0.0" }));

// Root router - all features
app.route("/", kortexaRouter);
app.route("/studio", forgeRouter);
app.route("/", platform);

// Error handling middleware
app.onError((err, c) => {
  console.error(`[${c.req.method} ${c.req.path}] ${err.message}`, err.stack);
  const requestId = crypto.randomUUID();
  const databaseFailure = /database|d1|sql|quota|rate.?limit/i.test(err.message);
  return c.json({
    error: databaseFailure ? "Service data is temporarily unavailable" : "Request could not be completed",
    diagnostics: { code: databaseFailure ? "DATA_SERVICE_UNAVAILABLE" : "UNHANDLED_REQUEST_ERROR", requestId, retryable: true },
  }, databaseFailure ? 503 : 500);
});

// 404 handler
app.notFound((c) => c.json({ error: "Not found" }, 404));

export default {
  fetch(
    request: Request,
    env: D1Bindings,
    executionCtx?: Parameters<typeof app.fetch>[2],
  ) {
    return app.fetch(
      request,
      { ...env, DB: adaptD1Database(env.DB) },
      executionCtx,
    );
  },
};
