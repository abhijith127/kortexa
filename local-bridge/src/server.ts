import { timingSafeEqual } from "node:crypto";
import { realpath } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { stages, safeCandidatePath, verifyWorkspace } from "./verification";
import { callTool, listServers, setToolEnabled } from "./mcp";

async function main() {
  const secret = process.env.KORTEXA_BRIDGE_TOKEN;
  if (!secret || secret.length < 24) throw new Error("Set a KORTEXA_BRIDGE_TOKEN of at least 24 characters.");
  const root = await realpath(process.env.KORTEXA_BRIDGE_ROOT ?? process.cwd());
  const expected = Buffer.from(secret);
  const allowedOrigin = process.env.KORTEXA_BRIDGE_ORIGIN ?? "http://localhost:5173";
  const app = new Hono();
  app.use("*", async (c, next) => {
    const origin = c.req.header("Origin");
    if (c.req.header("Host") !== "127.0.0.1:4319" || (origin !== undefined && origin !== allowedOrigin)) return c.json({ error: "Untrusted bridge origin or host." }, 403);
    if (origin) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Access-Control-Allow-Headers", "Content-Type, X-Kortexa-Bridge-Token");
      c.header("Access-Control-Allow-Methods", "POST, OPTIONS");
      c.header("Vary", "Origin");
    }
    if (c.req.method === "OPTIONS") return c.body(null, 204);
    const presented = Buffer.from(c.req.header("X-Kortexa-Bridge-Token") ?? "");
    if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) return c.json({ error: "Bridge authentication required." }, 401);
    await next();
  });
  app.use("*", bodyLimit({ maxSize: 500000 }));
  let verifying = false;
  app.post("/verify", async c => {
    const input = await c.req.json().catch(() => null);
    if (!input?.files || Array.isArray(input.files) || typeof input.files !== "object" ||
      Object.keys(input.files).length > 24 || Object.entries(input.files).some(([path, value]) => !safeCandidatePath(path) || typeof value !== "string" || value.length > 40000) ||
      !Array.isArray(input.stages) || !input.stages.length || input.stages.length > 4 || input.stages.some((stage: unknown) => !stages.includes(stage as typeof stages[number]))) {
      return c.json({ error: "Invalid candidate files or verification stages." }, 400);
    }
    if (verifying) return c.json({ error: "The runner is busy." }, 503);
    verifying = true;
    try { return c.json(await verifyWorkspace(root, input)); }
    catch { return c.json({ passed: false, stage: "setup", exitCode: 1, errorDigest: ["Could not prepare the isolated workspace. Check project dependencies and requested test path."], durationMs: 0 }); }
    finally { verifying = false; }
  });
  app.post("/mcp/list", async c => c.json({ servers: await listServers(root) }));
  app.post("/mcp/toggle", async c => {
    const body = await c.req.json().catch(() => null);
    if (typeof body?.server !== "string" || typeof body.tool !== "string" || typeof body.enabled !== "boolean") return c.json({ error: "Invalid tool preference." }, 400);
    return await setToolEnabled(root, body.server, body.tool, body.enabled) ? c.json({ ok: true }) : c.json({ error: "Unknown or denied MCP tool." }, 403);
  });
  app.post("/mcp/call", async c => {
    const body = await c.req.json().catch(() => null);
    if (typeof body?.server !== "string" || typeof body.tool !== "string" || !body.arguments || typeof body.arguments !== "object" || Array.isArray(body.arguments)) return c.json({ error: "Invalid MCP call." }, 400);
    const response = await callTool(root, body.server, body.tool, body.arguments, body.approved === true);
    return response.ok ? c.json(response) : c.json(response, response.denied ? 403 : 502);
  });
  serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 4319 }, () => console.log("Kortexa bridge listening on 127.0.0.1:4319"));
}
void main();
