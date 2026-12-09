import { bridgeRequest, runChecks } from "../agent/verifyLoop";
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { getGates, type Database } from "../gates";
import { checkEditPermission } from "../agent/permissions";
import { astQualityGate, executeVerifyAndRepairLoop } from "../agent/verify";
import { buildContext, parseWorkspaceFiles, tokenEstimate, type WorkspaceFiles } from "../agent/contextEngine";
import { applySearchReplace } from "../forge/patch";
import { compactConversationHistory } from "../context/conversation";
import { deterministicPrePass, sha256 } from "../engine/deterministic";
import { resolveDeterministicClause } from "../gates/deterministic";
import { readBYOK } from "../middleware/byok";
import { recordBYOKUsage } from "../middleware/quota";

export const platform = new Hono<{ Bindings: { DB: Database; MCP_TRUSTED_ENDPOINTS?: string; BRIDGE_URL?: string; KORTEXA_BRIDGE_TOKEN?: string } }>();
const db = (c: Context) => c.env.DB as Database;
const uid = (c: Context): number => c.get("userId");
const id = () => crypto.randomUUID();
const now = () => Date.now();
const text = (value: unknown, limit: number) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const preset = (value: unknown) => value === "student_lab" || value === "agency_client" ? value : "general";
const mode = (value: unknown) => value === "forge" ? "forge" : "mindspace";
async function workspace(c: Context, key: string) {
  return (await db(c).query("SELECT * FROM workspaces WHERE id=? AND user_id=?", [key, uid(c)])).rows[0];
}
async function session(c: Context, key: string) {
  return (await db(c).query("SELECT * FROM sessions WHERE id=? AND user_id=?", [key, uid(c)])).rows[0];
}
async function payload(c: Context): Promise<Record<string, unknown>> {
  const value: unknown = await c.req.json().catch(() => undefined);
  return isObject(value) ? value : {};
}

platform.get("/workspaces", async c => c.json((await db(c).query("SELECT id,name,preset,active_mode,revision FROM workspaces WHERE user_id=? ORDER BY updated_at DESC LIMIT 100", [uid(c)])).rows));
platform.post("/workspaces", async c => {
  const body = await payload(c);
  const name = text(body.name, 120);
  const files = parseWorkspaceFiles(body.files ?? {});
  if (!name || !files) return c.json({ error: "A name and valid workspace files are required." }, 400);
  const key = id();
  await db(c).query("INSERT INTO workspaces(id,user_id,name,preset,rules_md,active_mode,files_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
    [key, uid(c), name, preset(body.preset), text(body.rules, 12000), mode(body.mode), JSON.stringify(files), now(), now()]);
  return c.json({ id: key, name }, 201);
});
platform.patch("/workspaces/:id", async c => {
  const row = await workspace(c, c.req.param("id"));
  if (!row) return c.notFound();
  const body = await payload(c);
  await db(c).query("UPDATE workspaces SET name=?,preset=?,active_mode=?,updated_at=? WHERE id=? AND user_id=?",
    [text(body.name, 120) || row.name, body.preset === undefined ? row.preset : preset(body.preset), body.mode === undefined ? row.active_mode : mode(body.mode), now(), row.id, uid(c)]);
  return c.json({ id: row.id });
});
platform.get("/workspaces/:id/rules", async c => {
  const row = await workspace(c, c.req.param("id"));
  return row ? c.json({ rules: row.rules_md, preset: row.preset }) : c.notFound();
});
platform.put("/workspaces/:id/rules", async c => {
  const body = await payload(c);
  const row = await workspace(c, c.req.param("id"));
  if (!row) return c.notFound();
  if (typeof body.rules !== "string" || body.rules.length > 12000) return c.json({ error: "Rules must be text up to 12,000 characters." }, 400);
  await db(c).query("UPDATE workspaces SET rules_md=?,updated_at=? WHERE id=? AND user_id=?", [body.rules, now(), row.id, uid(c)]);
  return c.json({ rules: body.rules });
});
platform.get("/workspaces/:id/sessions", async c => c.json((await db(c).query("SELECT id,title,execution_mode,updated_at FROM sessions WHERE workspace_id=? AND user_id=? ORDER BY updated_at DESC LIMIT 40", [c.req.param("id"), uid(c)])).rows));
platform.post("/workspaces/:id/sessions", async c => {
  const row = await workspace(c, c.req.param("id"));
  if (!row) return c.notFound();
  const body = await payload(c);
  const key = id();
  await db(c).query("INSERT INTO sessions(id,workspace_id,user_id,title,mode,execution_mode,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    [key, row.id, uid(c), text(body.title, 120) || "Forge session", mode(body.mode ?? row.active_mode), body.executionMode === "agent" ? "agent" : "plan", now(), now()]);
  return c.json({ id: key }, 201);
});

const registries = {
  memory: { table: "memory_entries", columns: "id,workspace_id,tier,category,content,pinned,token_estimate", toggle: false },
  skills: { table: "skills", columns: "id,workspace_id,slug,name,description,invocation_mode,enabled,token_cost", toggle: true },
  plugins: { table: "plugins", columns: "id,workspace_id,slug,name,version,description,enabled", toggle: true },
  hooks: { table: "hooks", columns: "id,workspace_id,event,matcher,handler_type,handler_config_json,enabled", toggle: true },
  mcp: { table: "mcp_servers", columns: "id,workspace_id,name,endpoint_url,transport,tools_json,enabled_tools_json,permission_default,enabled", toggle: true },
} as const;
const slugPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;
const hookEvents = ["SessionStart","UserPromptSubmit","PreToolUse","PostToolUse","PostEdit","OnStop","OnError","SessionEnd"];
for (const [route, config] of Object.entries(registries)) {
  platform.get(`/${route}`, async c => c.json((await db(c).query(
    `SELECT ${config.columns} FROM ${config.table} WHERE user_id=? AND (workspace_id IS NULL OR workspace_id=?) ORDER BY id LIMIT 150`,
    [uid(c), c.req.query("workspaceId") ?? ""])).rows));
  platform.delete(`/${route}/:id`, async c => {
    const result = await db(c).query(`DELETE FROM ${config.table} WHERE id=? AND user_id=? RETURNING id`, [c.req.param("id"), uid(c)]);
    return result.rows.length ? c.json({ id: c.req.param("id") }) : c.notFound();
  });
  platform.patch(`/${route}/:id`, async c => {
    const body = await payload(c);
    const values: Record<string, unknown> = {};
    if (config.toggle && typeof body.enabled === "boolean") values.enabled = Number(body.enabled);
    if (route === "memory") {
      if (typeof body.pinned === "boolean") values.pinned = Number(body.pinned);
      if (typeof body.content === "string" && body.content.trim()) {
        values.content = text(body.content, 8000);
        values.token_estimate = tokenEstimate(String(values.content));
      }
      values.updated_at = now();
    }
    if (route === "mcp" && Array.isArray(body.enabledTools)) values.enabled_tools_json = JSON.stringify(body.enabledTools.filter(item => typeof item === "string").slice(0, 50));
    const pairs = Object.entries(values);
    if (!pairs.length) return c.json({ error: "Supply an editable field." }, 400);
    const result = await db(c).query(`UPDATE ${config.table} SET ${pairs.map(([column]) => column + "=?").join(",")} WHERE id=? AND user_id=? RETURNING id`,
      [...pairs.map(([, value]) => value), c.req.param("id"), uid(c)]);
    return result.rows.length ? c.json({ id: c.req.param("id") }) : c.notFound();
  });
}

platform.post("/memory", async c => {
  const body = await payload(c);
  const key = id();
  const workspaceId = text(body.workspaceId, 80) || null;
  const tier = body.tier === "project" || body.tier === "session" ? body.tier : "long_term";
  const content = text(body.content, 8000);
  if (!content || (!workspaceId && tier !== "long_term") || (workspaceId && !await workspace(c, workspaceId))) return c.json({ error: "Supply memory text and a valid workspace for scoped memory." }, 400);
  await db(c).query("INSERT INTO memory_entries(id,user_id,workspace_id,tier,category,content,token_estimate,pinned,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    [key, uid(c), workspaceId, tier, text(body.category, 80) || "general", content, tokenEstimate(content), Number(body.pinned === true), now(), now()]);
  return c.json({ id: key }, 201);
});

platform.post("/skills", async c => {
  const input = await payload(c);
  const workspaceId = text(input.workspaceId, 80) || null;
  if (workspaceId && !await workspace(c, workspaceId)) return c.notFound();
  const source = text(input.markdown, 30000);
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/.exec(source);
  if (!match) return c.json({ error: "Supply SKILL.md with front matter and Markdown instructions." }, 400);
  const metadata = Object.fromEntries([...match[1].matchAll(/^([\w-]+):[ \t]*([^\r\n]+)$/gm)].map(field => [field[1], field[2].trim().replace(/^["']|["']$/g, "")]));
  const slug = text(metadata.name, 80).toLowerCase();
  const description = text(metadata.description, 600);
  if (!slugPattern.test(slug) || !description) return c.json({ error: "Front matter needs a kebab-case name and description." }, 400);
  const invocation = metadata["disable-model-invocation"] === "true" || metadata.invocation === "slash_only" ? "slash_only" : "auto_and_slash";
  const key = id();
  const result = await db(c).query("INSERT OR IGNORE INTO skills(id,user_id,workspace_id,slug,name,description,invocation_mode,frontmatter_json,body_md,scope,source_type,token_cost,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id",
    [key, uid(c), workspaceId, slug, slug, description, invocation, JSON.stringify(metadata), match[2].trim(), workspaceId ? "workspace" : "global", "claude_import", tokenEstimate(match[2]), now(), now()]);
  return result.rows.length ? c.json({ id: key, slug }, 201) : c.json({ error: "A skill with this name already exists in this scope." }, 409);
});
platform.post("/skills/reload", async c => {
  const { rows } = await db(c).query("SELECT count(*) AS enabled FROM skills WHERE user_id=? AND enabled=1", [uid(c)]);
  return c.json({ enabled: rows[0]?.enabled ?? 0, loading: "Next turn reads the current registry" });
});
platform.post("/plugins", async c => {
  const body = await payload(c);
  const manifest = body.manifest;
  const workspaceId = text(body.workspaceId, 80) || null;
  if (workspaceId && !await workspace(c, workspaceId)) return c.notFound();
  if (!isObject(manifest) || !slugPattern.test(text(manifest.name, 80)) || JSON.stringify(manifest).length > 20000) return c.json({ error: "Supply a plugin.json manifest with a kebab-case name." }, 400);
  const key = id();
  await db(c).query("INSERT INTO plugins(id,user_id,workspace_id,slug,name,version,description,manifest_json,scope,installed_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    [key, uid(c), workspaceId, manifest.name, manifest.name, text(manifest.version, 40) || "1.0.0", text(manifest.description, 600), JSON.stringify(manifest), workspaceId ? "workspace" : "global", now()]);
  return c.json({ id: key }, 201);
});
platform.post("/hooks", async c => {
  const body = await payload(c);
  const workspaceId = text(body.workspaceId, 80) || null;
  if (workspaceId && !await workspace(c, workspaceId)) return c.notFound();
  if (!hookEvents.includes(String(body.event)) || !["allow","ask","deny"].includes(String(body.decision))) return c.json({ error: "Supply a lifecycle event and a declarative permission decision." }, 400);
  const key = id();
  await db(c).query("INSERT INTO hooks(id,user_id,workspace_id,event,matcher,handler_type,handler_config_json,blocking,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
    [key, uid(c), workspaceId, body.event, text(body.matcher, 150) || "*", "prompt", JSON.stringify({ decision: body.decision, reason: text(body.reason, 300) }), 1, now()]);
  return c.json({ id: key }, 201);
});
platform.post("/mcp", async c => {
  const body = await payload(c);
  const workspaceId = text(body.workspaceId, 80) || null;
  if (workspaceId && !await workspace(c, workspaceId)) return c.notFound();
  const name = text(body.name, 120);
  const endpoint = text(body.endpoint, 1500);
  let url: URL;
  try { url = new URL(endpoint); } catch { return c.json({ error: "Supply a valid HTTPS MCP endpoint." }, 400); }
  if (!name || url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return c.json({ error: "Use an HTTPS endpoint without credentials." }, 400);
  const key = id();
  await db(c).query("INSERT INTO mcp_servers(id,user_id,workspace_id,name,transport,endpoint_url,created_at) VALUES(?,?,?,?,?,?,?)",
    [key, uid(c), workspaceId, name, "http", endpoint, now()]);
  return c.json({ id: key }, 201);
});
platform.post("/mcp/:id/discover", async c => {
  const { rows } = await db(c).query("SELECT endpoint_url FROM mcp_servers WHERE id=? AND user_id=? AND enabled=1", [c.req.param("id"), uid(c)]);
  if (!rows.length) return c.notFound();
  const endpoint: string = rows[0].endpoint_url;
  const trusted = typeof c.env.MCP_TRUSTED_ENDPOINTS === "string" ? c.env.MCP_TRUSTED_ENDPOINTS.split(",").map((value: string) => value.trim()) : [];
  if (!trusted.includes(endpoint)) return c.json({ error: "This endpoint is outside the Worker administrator's exact MCP allowlist." }, 403);
  const rpc = async (method: string, params: object, sessionId?: string, notification = false) =>
    fetch(endpoint, { method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-03-26", ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", ...(notification ? {} : { id: 1 }), method, params }) });
  try {
    const init = await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "Kortexa", version: "1.0.0" } });
    if (!init.ok) throw Error("Initialization failed");
    const sessionId = init.headers.get("Mcp-Session-Id") ?? undefined;
    await init.body?.cancel();
    await rpc("notifications/initialized", {}, sessionId, true).then(response => response.body?.cancel());
    const list = await rpc("tools/list", {}, sessionId);
    if (!list.ok) throw Error("Discovery failed");
    const reader = list.body?.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    while (reader) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.length;
      if (bytes > 128000) { await reader.cancel(); throw Error("Discovery response too large"); }
      chunks.push(part.value);
      if (list.headers.get("Content-Type")?.includes("text/event-stream") && new TextDecoder().decode(part.value).includes("\n\n")) { await reader.cancel(); break; }
    }
    const raw = await new Blob(chunks).text();
    const event = raw.split(/\r?\n/).find(line => line.startsWith("data:"));
    const decoded = JSON.parse(event ? event.slice(5) : raw);
    if (!Array.isArray(decoded.result?.tools)) throw Error("Invalid tool metadata");
    const tools = decoded.result.tools.slice(0, 50).flatMap((tool: unknown) =>
      isObject(tool) && typeof tool.name === "string" ? [{ name: text(tool.name, 160), description: text(tool.description, 300) }] : []);
    await db(c).query("UPDATE mcp_servers SET tools_json=? WHERE id=? AND user_id=?", [JSON.stringify(tools), c.req.param("id"), uid(c)]);
    return c.json({ tools });
  } catch { return c.json({ error: "Trusted MCP server discovery failed." }, 502); }
});

async function compact(c: Context, sessionId: string) {
  const rows = (await db(c).query("SELECT role,content FROM session_messages WHERE session_id=? ORDER BY created_at DESC,rowid DESC LIMIT 40", [sessionId])).rows.reverse();
  const summary = compactConversationHistory(rows);
  await db(c).query("UPDATE sessions SET compacted_summary=?,updated_at=? WHERE id=? AND user_id=?", [summary, now(), sessionId, uid(c)]);
  return summary;
}
platform.post("/session/:id/compact", async c => {
  const row = await session(c, c.req.param("id"));
  return row ? c.json({ summary: await compact(c, row.id) }) : c.notFound();
});
platform.get("/session/:id/audit", async c => {
  const row = await session(c, c.req.param("id"));
  if (!row) return c.notFound();
  return c.json((await db(c).query("SELECT * FROM audit_logs WHERE session_id=? AND user_id=? ORDER BY created_at DESC,rowid DESC LIMIT 200", [row.id, uid(c)])).rows.reverse());
});
platform.get("/session/:id/checkpoints", async c => {
  const row = await session(c, c.req.param("id"));
  if (!row) return c.notFound();
  return c.json((await db(c).query("SELECT id,turn_index,label,summary,created_at FROM session_checkpoints WHERE session_id=? ORDER BY created_at DESC LIMIT 60", [row.id])).rows);
});
platform.post("/checkpoints/:id/rewind", async c => {
  const { rows } = await db(c).query("SELECT p.* FROM session_checkpoints p JOIN sessions s ON s.id=p.session_id WHERE p.id=? AND s.user_id=?", [c.req.param("id"), uid(c)]);
  if (!rows.length) return c.notFound();
  const point = rows[0];
  const changed = await db(c).query("UPDATE workspaces SET files_json=?, revision=revision+1,updated_at=? WHERE id=? AND user_id=? RETURNING revision",
    [point.file_snapshots_json, now(), point.workspace_id, uid(c)]);
  return c.json({ files: JSON.parse(point.file_snapshots_json), revision: changed.rows[0]?.revision });
});

platform.post("/agent/stream", async c => {
  const body = await payload(c);
  const prompt = text(body.prompt, 8000);
  const row = await session(c, text(body.sessionId, 80));
  const space = row && await workspace(c, row.workspace_id);
  if (!row || !space || space.id !== body.workspaceId) return c.notFound();
  if (!prompt) return c.json({ error: "A prompt is required." }, 400);
  if (Array.isArray(body.attachments) && body.attachments.length) return c.json({ error: "Use the existing media routes for binary attachments." }, 422);
  const gates = getGates(c);
  if (!gates) return c.json({ error: "Routing is unavailable." }, 503);
  let byok: ReturnType<typeof readBYOK>;
  try { byok = readBYOK(c); } catch { return c.json({ error: "Invalid BYOK credentials." }, 400); }
  const execution = body.executionMode === "agent" && row.mode === "forge" ? "agent" : "plan";
  const files: WorkspaceFiles = parseWorkspaceFiles(JSON.parse(space.files_json)) ?? {};
  const prior = (await db(c).query("SELECT role,content FROM session_messages WHERE session_id=? ORDER BY created_at DESC,rowid DESC LIMIT 40", [row.id])).rows.reverse();
  const turn = now();
  await db(c).query("INSERT INTO session_messages(id,session_id,role,content,created_at) VALUES(?,?,?,?,?)", [id(), row.id, "user", prompt, turn]);
  await db(c).query("UPDATE sessions SET execution_mode=?,updated_at=? WHERE id=? AND user_id=?", [execution, turn, row.id, uid(c)]);
  const hooks = (await db(c).query("SELECT event,matcher,handler_config_json FROM hooks WHERE user_id=? AND (workspace_id IS NULL OR workspace_id=?) AND handler_type='prompt' AND enabled=1 ORDER BY created_at", [uid(c), space.id])).rows;
  return streamSSE(c, async stream => {
    const emit = (event: string, data: unknown) => stream.writeSSE({ event, data: JSON.stringify(data) });
    const audit = async (stage: string, status = "ok", details: Record<string, unknown> = {}) => {
      await db(c).query("INSERT INTO audit_logs(id,session_id,workspace_id,user_id,turn_index,stage,model_alias,provider,tokens_in,tokens_out,latency_ms,status,details_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        [id(), row.id, space.id, uid(c), turn, stage, details.alias ?? null, details.provider ?? null,
          details.tokensIn ?? 0, details.tokensOut ?? 0, details.latencyMs ?? 0, status, JSON.stringify(details), now()]);
    };
    const fire = async (event: string, target: string) => {
      let blocked = false;
      for (const hook of hooks.filter(hook => hook.event === event && (hook.matcher === "*" || hook.matcher === target))) {
        const decision = JSON.parse(hook.handler_config_json);
        const denied = decision.decision === "deny" || decision.decision === "ask" && body.approved !== true;
        await audit("hook", denied ? "blocked" : "ok", { event, decision: decision.decision, reason: decision.reason });
        await emit("hook_event", { event, ...decision, blocked: denied });
        blocked ||= denied;
      }
      return blocked;
    };
    const finish = async (output: string, tokens = 0) => {
      await db(c).query("INSERT INTO session_messages(id,session_id,role,content,token_count,created_at) VALUES(?,?,?,?,?,?)", [id(), row.id, "assistant", output, tokens, now()]);
      await fire("OnStop", "*");
      await emit("done", { output, tokensUsed: tokens });
    };
    try {
      await emit("meta", { sessionId: row.id, workspaceId: space.id, executionMode: execution });
      if (!prior.length && await fire("SessionStart", "*") || await fire("UserPromptSubmit", "*")) throw Error("A lifecycle hook blocked this turn.");
      if (prompt === "/compact") {
        const summary = await compact(c, row.id);
        await audit("compact");
        return await finish(summary);
      }
      const prePass = await deterministicPrePass(db(c), prompt, "", uid(c), row.mode, false);
      const result = prePass.output ?? resolveDeterministicClause(prompt, body.mode === "family" ? "family" : "student", gates.deterministic);
      if (result) {
        await audit("deterministic");
        await emit("deterministic_hit", { output: result, tokensUsed: 0 });
        return await finish(result);
      }
      const { rows: memory } = await db(c).query("SELECT id,content FROM memory_entries WHERE user_id=? AND (workspace_id IS NULL OR workspace_id=?) ORDER BY pinned DESC,updated_at DESC LIMIT 8", [uid(c), space.id]);
      const context = buildContext(prompt, files, space.rules_md, space.preset, memory);
      const { rows: index } = await db(c).query("SELECT id,slug,description,invocation_mode FROM skills WHERE user_id=? AND (workspace_id IS NULL OR workspace_id=?) AND enabled=1 LIMIT 100", [uid(c), space.id]);
      const slash = /^\/([a-z0-9-]+)(?:\s|$)/.exec(prompt)?.[1];
      const words = new Set(prompt.toLowerCase().match(/[a-z]{5,}/g) ?? []);
      const match = index.find(skill => skill.slug === slash) ?? (!slash ? index.find(skill => skill.invocation_mode === "auto_and_slash"
        && (String(skill.description).toLowerCase().match(/[a-z]{5,}/g) ?? []).filter(word => words.has(word)).length >= 2) : undefined);
      let skillBody = "";
      if (match) {
        const skill = (await db(c).query("SELECT body_md FROM skills WHERE id=? AND user_id=? AND enabled=1", [match.id, uid(c)])).rows[0];
        skillBody = skill?.body_md?.slice(0, 6500) ?? "";
        await audit("skill", "ok", { slug: match.slug });
        await emit("skill_loaded", { slug: match.slug, tokenEstimate: tokenEstimate(skillBody) });
      }
      const recent = prior.slice(-8).map(message => ({ role: message.role === "assistant" ? "assistant" as const : "user" as const, content: String(message.content).slice(0, 1000) }));
      const count = { system: tokenEstimate(prompt), rules: tokenEstimate(context.rules), repository: tokenEstimate(context.repo), mentions: tokenEstimate(JSON.stringify(context.mentions)), skills: tokenEstimate(skillBody), history: tokenEstimate(JSON.stringify(recent)) };
      const window = 8192;
      const total = Object.values(count).reduce((a, b) => a + b, 0);
      let summary = row.compacted_summary;
      if (total >= window * 0.75) { summary = await compact(c, row.id); await audit("compact"); }
      await emit("token_meter", { segments: count, total, window, estimated: true });
      const input = JSON.stringify({ prompt, context, skill: skillBody, memory: memory.slice(0, 4).map(item => text(item.content, 450)), summary });
      const cache = await deterministicPrePass(db(c), input, await sha256(space.files_json), uid(c), row.mode, !byok && execution === "plan" && !prior.length);
      if (cache.cached) {
        await audit("cache");
        await emit("deterministic_hit", { output: cache.cached, tokensUsed: 0, cache: true });
        return await finish(cache.cached);
      }
      const send = async (instruction: string, alias: "kortexa-fast" | "kortexa-coder", budget: number) => {
        if (stream.aborted) throw Error("Turn cancelled.");
        if (!byok) {
          const quota = await gates.rateLimit.getStatus(uid(c));
          if (!quota.available || quota.tpd_remaining <= 0) throw Error("No free quota is available.");
        }
        const started = performance.now();
        const routed = await gates.llmRouter.route(uid(c), instruction, { forcedAlias: alias, maxTokens: budget, cooldownReserved: true, byokProvider: byok ?? undefined, history: recent })
          .catch(() => { throw Error("The configured providers could not complete this step."); });
        if (byok && routed.tokensUsed !== undefined) await recordBYOKUsage(db(c), uid(c), byok.id, routed.tokensUsed).catch(() => undefined);
        const detail = { provider: routed.provider, model: routed.model, alias: routed.alias, tokensUsed: routed.tokensUsed ?? 0, tokensIn: routed.usage?.prompt_tokens ?? 0, tokensOut: routed.usage?.completion_tokens ?? 0, latencyMs: Math.round(performance.now() - started) };
        await audit("router", "ok", detail);
        await emit("router_decision", detail);
        return routed;
      };
      const target = text(body.filePath, 160);
      if (execution === "agent") {
        if (!target || !Object.hasOwn(files, target) || checkEditPermission(target) !== "Allow") throw Error("Select an existing, shareable source file for this Agent turn.");
        if (body.approved !== true || await fire("PreToolUse", target)) { await audit("tool", "blocked", { target }); throw Error("Approve this file edit before running Agent mode."); }
      }
      if (!byok && !await gates.rateLimit.markNovelLLMRequest(uid(c))) throw Error("Request cooldown active.");
      let tokens = 0;
      const reviewerNotes = await Promise.allSettled(["explorer", "tester"].map(async role => {
        await emit("subagent_start", { role });
        const review = await send(`Act as a read-only ${role}. Return a concise checklist grounded in this context. ${input}`, "kortexa-fast", 100);
        tokens += review.tokensUsed ?? 0;
        const summary = review.output.slice(0, 360);
        await audit("subagent", "ok", { role });
        await emit("subagent_done", { role, summary });
        return summary;
      }));
      const notes = reviewerNotes.flatMap(review => review.status === "fulfilled" ? [review.value] : []);
      if (execution === "plan") {
        const plan = await send(`Return a read-only numbered plan with risks and verification steps. ${input}\nReview notes: ${notes.join("\n")}`, "kortexa-fast", 430);
        if (cache.key) await db(c).query("INSERT OR REPLACE INTO prompt_cache(user_id,cache_key,payload) VALUES(?,?,?)", [uid(c), cache.key, plan.output]);
        return await finish(plan.output, tokens + (plan.tokensUsed ?? 0));
      }
      const verified = await executeVerifyAndRepairLoop(target, async diagnostics => {
        const patch = await send(`Use exact unique SEARCH/REPLACE blocks for ${target}. ${input}\nReview: ${notes.join("\n")}\nSource excerpt: ${files[target].slice(0, 3200)}\nVerification errors: ${diagnostics.join("\n")}`, "kortexa-coder", 650);
        tokens += patch.tokensUsed ?? 0;
        return applySearchReplace(files[target], patch.output);
      }, candidate => runChecks(c.env, candidate, { testFile: typeof body.testFile === "string" ? body.testFile : undefined }));
      await audit("verify", verified.change ? "ok" : "error", { attempts: verified.attempts, diagnostics: verified.diagnostics });
      await emit("verify_status", { passed: Boolean(verified.change), attempts: verified.attempts, diagnostics: verified.diagnostics, verification: verified.verification });
      if (!verified.change) throw Error("Verification failed. Workspace files were not changed.");
      const checkpointId = id();
      await db(c).query("INSERT INTO session_checkpoints(id,session_id,workspace_id,turn_index,label,summary,file_snapshots_json,created_at) VALUES(?,?,?,?,?,?,?,?)",
        [checkpointId, row.id, space.id, turn, "Before " + target, "Pre-edit workspace snapshot", space.files_json, now()]);
      const nextFiles = { ...files, [target]: verified.change.content };
      const updated = await db(c).query("UPDATE workspaces SET files_json=?,revision=revision+1,updated_at=? WHERE id=? AND user_id=? AND revision=? RETURNING revision",
        [JSON.stringify(nextFiles), now(), space.id, uid(c), space.revision]);
      if (!updated.rows.length) throw Error("Another turn changed the workspace. Start again with the latest revision.");
      await emit("checkpoint_created", { id: checkpointId, path: target });
      await emit("diff_hunk", { path: target, patch: verified.change.patch, content: verified.change.content });
      await audit("diff", "ok", { target, checkpointId });
      await fire("PostToolUse", target);
      await fire("PostEdit", target);
      await finish(`Updated ${target} and passed syntax verification.`, tokens);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 300) : "Turn failed.";
      await audit("tool", "error", { message });
      await fire("OnError", "*");
      await emit("error", { message });
    }
  });
});

platform.get("/artifacts", async c => c.json((await db(c).query("SELECT a.* FROM artifacts a JOIN sessions s ON s.id=a.session_id WHERE s.user_id=? AND (?='' OR s.id=?) ORDER BY a.created_at DESC LIMIT 100",
  [uid(c), c.req.query("sessionId") ?? "", c.req.query("sessionId") ?? ""])).rows));
platform.get("/artifacts/:id", async c => {
  const { rows } = await db(c).query("SELECT a.* FROM artifacts a JOIN sessions s ON s.id=a.session_id WHERE a.id=? AND s.user_id=?", [c.req.param("id"), uid(c)]);
  return rows.length ? c.json(rows[0]) : c.notFound();
});
platform.post("/artifacts/render", async c => {
  const body = await payload(c);
  const row = await session(c, text(body.sessionId, 80));
  if (!row) return c.notFound();
  const kind = text(body.kind, 30);
  let spec = body.spec;
  const title = text(body.title, 160);
  if (!title || !["diagram","slides","image_spec","video_spec","report","dataset","code"].includes(kind)) return c.json({ error: "Supply a supported artifact kind and title." }, 400);
  if (!isObject(spec) && text(body.prompt, 6000)) {
    const gates = getGates(c);
    if (!gates) return c.json({ error: "Routing is unavailable." }, 503);
    const shape = kind === "slides" ? '{"slides":[{"title":"","objective":"","bullets":[""],"notes":"","visual":""}]}'
      : kind === "video_spec" ? '{"shots":[{"title":"","duration":5,"caption":"","motion":"","voiceover":""}]}'
      : kind === "image_spec" ? '{"subject":"","environment":"","lighting":"","composition":"","exclusions":""}'
      : kind === "dataset" ? '{"rows":[{}]}' : '{"content":""}';
    try {
      const key = readBYOK(c);
      if (!key) {
        const quota = await gates.rateLimit.getStatus(uid(c));
        if (!quota.available || quota.tpd_remaining <= 0) return c.json({ error: "No free quota is available." }, 429);
      }
      const blueprint = await gates.llmRouter.route(uid(c), `Create a grounded ${kind} blueprint. No claims of sourced facts without provided evidence. Return only JSON shaped like ${shape}. Request: ${text(body.prompt, 6000)}`,
        { forcedAlias: "kortexa-fast", maxTokens: 760, byokProvider: key ?? undefined });
      if (key && blueprint.tokensUsed !== undefined) await recordBYOKUsage(db(c), uid(c), key.id, blueprint.tokensUsed).catch(() => undefined);
      spec = JSON.parse(blueprint.output.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } catch { return c.json({ error: "The provider did not produce a usable artifact blueprint." }, 502); }
  }
  if (!isObject(spec) || JSON.stringify(spec).length > 60000) return c.json({ error: "Supply a valid structured specification." }, 400);
  let content: string;
  if (kind === "slides" || kind === "video_spec") {
    const items = kind === "slides" ? spec.slides : spec.shots;
    if (!Array.isArray(items) || !items.length || items.length > 30 || items.some(item => !isObject(item) || !text(item.title, 120) || (kind === "video_spec" && (typeof item.duration !== "number" || item.duration < 1 || item.duration > 180)))) {
      return c.json({ error: "Slides need titles. Storyboard shots need titles and durations of 1–180 seconds." }, 422);
    }
    content = items.map(item => `## ${text(item.title, 120)}${kind === "video_spec" ? ` · ${item.duration}s` : ""}\n${Array.isArray(item.bullets) ? item.bullets.slice(0, 5).map((bullet: unknown) => "- " + text(bullet, 140)).join("\n") : text(item.caption, 300)}`).join("\n\n");
  } else if (kind === "image_spec") {
    const fields = ["subject", "environment", "lighting", "composition", "exclusions"];
    if (fields.some(field => typeof spec[field] !== "string" || !text(spec[field], 600))) return c.json({ error: "Fill in subject, environment, lighting, composition, and exclusions." }, 422);
    content = fields.map(field => `## ${field}\n${text(spec[field], 600)}`).join("\n\n");
  } else if (kind === "dataset") {
    if (!Array.isArray(spec.rows) || spec.rows.some(item => !isObject(item))) return c.json({ error: "A dataset requires an array of row objects." }, 422);
    content = JSON.stringify(spec.rows, null, 2);
  } else {
    content = text(spec.content, 30000);
    if (!content) return c.json({ error: "Supply artifact source text." }, 422);
  }
  const key = id();
  const mime = kind === "dataset" ? "application/json" : kind === "code" ? "text/plain" : "text/markdown";
  await db(c).query("INSERT INTO artifacts(id,session_id,workspace_id,kind,title,mime_type,structured_spec_json,content_text,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
    [key, row.id, row.workspace_id, kind, title, mime, JSON.stringify(spec), content, now()]);
  return c.json({ id: key, title, kind, mime_type: mime, content_text: content, structured_spec: spec }, 201);
});


platform.get("/mcp/servers", async c => {
  const response = await bridgeRequest(c.env, "/mcp/list", {}, 8500);
  if (!response?.ok) return c.json({ connected: false, servers: [] });
  const data = await response.json().catch(() => null) as { servers?: unknown[] } | null;
  return c.json({ connected: Boolean(data), servers: Array.isArray(data?.servers) ? data.servers : [] });
});
platform.post("/mcp/servers/toggle", async c => {
  const body = await payload(c);
  if (typeof body.server !== "string" || typeof body.tool !== "string" || typeof body.enabled !== "boolean") return c.json({ error: "Invalid tool preference." }, 400);
  const response = await bridgeRequest(c.env, "/mcp/toggle", { server: body.server, tool: body.tool, enabled: body.enabled }, 8500);
  if (!response?.ok) return c.json({ error: "Bridge unavailable or tool denied." }, response?.status === 403 ? 403 : 503);
  return c.json({ ok: true });
});
