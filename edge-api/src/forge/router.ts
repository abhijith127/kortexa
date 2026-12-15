import { runChecks } from "../agent/verifyLoop";
import { Hono } from "hono";
import { getGates, type Database } from "../gates";
import { classifyDecision, type ForgeIntent } from "../decision/classifier";
import { readBYOK } from "../middleware/byok";
import { recordBYOKUsage, recordSavings } from "../middleware/quota";
import { parseResponseBlocks, solveSymbolicMath } from "../router/kortexaRouter";
import { formatStudyCards, parseMathRequest, resolveDeterministicClause } from "../gates/deterministic";
import { sliceSymbols } from "./astSlicer";
import { templates } from "./templates";
import { deterministicPrePass, sha256 } from "../engine/deterministic";
import { buildRankedRepoMap } from "../context/repoMap";
import { compactConversationHistory } from "../context/conversation";
import { astQualityGate, executeVerifyAndRepairLoop } from "../agent/verify";
import { checkEditPermission } from "../agent/permissions";
import { applySearchReplace } from "./patch";

type Task = { id: string; filePath: string; exports: string[]; imports: string[]; taskSummary: string };
/** Forge talks to models as a coding tool: plain source or patches, never the chat's pipe-tag answer format. */
const FORGE_SYSTEM_PROMPT = "You are a precise code editor. Return exactly the format the user asks for (source code, JSON, or SEARCH/REPLACE blocks) with no prose, no greetings and no tags.";

/** Drop chat answer-format lines (e.g. "DEF|RULE|EX|CODE") and leading "CODE|" tags that would otherwise land in source files. */
export function stripAnswerMarkers(output: string): string {
  return output
    .split("\n")
    .filter(line => !/^\s*(?:AIM|ALGO|CODE|VIVA|SLIDE|DEF|RULE|EX)(?:\|(?:AIM|ALGO|CODE|VIVA|SLIDE|DEF|RULE|EX))*\|?\s*$/.test(line))
    .map(line => line.replace(/^(?:AIM|ALGO|CODE|VIVA|SLIDE|DEF|RULE|EX)\|\s?/, ""))
    .join("\n");
}

const budgets = { PLAN_GRAPH: 700, SURGICAL_CODE: 750, AUTO_REPAIR: 350 } as const;
const isPath = (path: unknown): path is string => typeof path === "string" && path.length < 160
  && /^[a-z\d_.-]+(?:\/[a-z\d_.-]+)*$/i.test(path) && !path.split("/").some(part => part === ".." || part === ".");
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 16 && value.every(item => typeof item === "string" && item.length <= 160);

/** Pull the JSON task array out of a model reply, even when it is fenced or wrapped in prose. */
export function extractPlanJson(output: string): unknown {
  const text = output.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try { return JSON.parse(text); } catch { /* fall through to the bracket scan */ }
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end <= start) throw new Error("Provider returned no task list.");
  return JSON.parse(text.slice(start, end + 1));
}

export function parsePlan(output: string): Task[] {
  const raw = extractPlanJson(output);
  if (!Array.isArray(raw)) throw new Error("Provider returned an invalid task graph.");
  // Fill small omissions (ids, empty export/import lists) instead of failing the whole plan.
  const tasks = raw.slice(0, 12).map((task: Partial<Task> | null, index) => task && typeof task === "object" ? {
    ...task,
    id: typeof task.id === "string" && task.id.trim() ? task.id : `task-${index + 1}`,
    exports: Array.isArray(task.exports) ? task.exports.filter(item => typeof item === "string") : [],
    imports: Array.isArray(task.imports) ? task.imports.filter(item => typeof item === "string") : [],
    taskSummary: typeof task.taskSummary === "string" && task.taskSummary.trim() ? task.taskSummary : `Update ${task.filePath}`,
  } as Task : null).filter((task): task is Task => task !== null && isPath(task.filePath));
  if (!tasks.length || tasks.some(task => !stringArray(task.exports) || !stringArray(task.imports))) {
    throw new Error("Provider returned an invalid task graph.");
  }
  // Two steps on one file are one task: merge them, and give every task a unique id.
  const byPath = new Map<string, Task>();
  for (const task of tasks) {
    const seen = byPath.get(task.filePath);
    if (!seen) { byPath.set(task.filePath, { ...task }); continue; }
    seen.exports = [...new Set([...seen.exports, ...task.exports])];
    seen.imports = [...new Set([...seen.imports, ...task.imports])];
    if (!seen.taskSummary.includes(task.taskSummary)) seen.taskSummary = `${seen.taskSummary}; ${task.taskSummary}`.slice(0, 300);
  }
  const ids = new Set<string>();
  const merged = [...byPath.values()].map((task, index) => {
    const id = ids.has(task.id) ? `task-${index + 1}` : task.id;
    ids.add(id);
    // A file never waits on itself.
    return { ...task, id, imports: task.imports.filter(path => path !== task.filePath) };
  });
  const pending = new Map(merged.map(task => [task.filePath, task]));
  const sorted: Task[] = [];
  while (pending.size) {
    const next = [...pending.values()].find(task => task.imports.every(path => !pending.has(path)));
    if (!next) throw new Error("Provider returned a cyclic task graph.");
    pending.delete(next.filePath);
    sorted.push(next);
  }
  return sorted;
}

export const forgeRouter = new Hono<{ Bindings: { DB: Database; BRIDGE_URL?: string; KORTEXA_BRIDGE_TOKEN?: string } }>();
forgeRouter.post("/forge", async c => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body.prompt !== "string" || body.prompt.length > 8_000) return c.json({ error: "Supply a prompt of at most 8,000 characters." }, 400);
  const userId = c.get("userId");
  const db = c.env.DB as Database;
  const requested = ["SCAFFOLD", "VAULT_HIT", "AST_SLICE", "VERIFY", ...Object.keys(budgets)].includes(body.intent) ? body.intent as ForgeIntent : undefined;
  const decision = classifyDecision({ prompt: body.prompt, mode: "studio", intent: requested });
  if (!("intent" in decision) || !decision.intent) return c.json({ error: "No Forge intent." }, 400);
  const { intent, prompt, skill } = decision;
  const inputFiles = body.files ?? {};
  if (typeof inputFiles !== "object" || !inputFiles || Array.isArray(inputFiles) || Object.keys(inputFiles).length > 32
    || Object.entries(inputFiles).some(([path, content]) => !isPath(path) || typeof content !== "string" || content.length > 40_000)) {
    return c.json({ error: "Supply up to 32 valid workspace files." }, 400);
  }
  const files = Object.fromEntries(Object.entries(inputFiles).filter(([path]) => checkEditPermission(path) === "Allow")) as Record<string, string>;
  const projectKey = typeof body.projectKey === "string" ? body.projectKey.slice(0, 120) : "";
  const started = performance.now();
  if (body.prompt.trim() === "/compact") {
    const entries = Array.isArray(body.history) ? body.history.slice(-28).filter((entry: unknown): entry is string => typeof entry === "string") : [];
    return c.json({ result: compactConversationHistory(entries.map((content: string) => ({ role: "user", content }))), tokens_used: 0 });
  }
  const template = typeof body.template === "string" && Object.hasOwn(templates, body.template) ? body.template
    : Object.keys(templates).find(name => prompt.toLowerCase().includes(name)) ?? "react-vite";
  const memory = `# KORTEXA\nProject: ${template}\nUse small patches and accessible defaults.\n`;
  const zero = async (result: Record<string, unknown>, estimate: number) => {
    await recordSavings(db, userId, estimate);
    return c.json({ intent, ...result, tokens_used: 0, tokens_saved: estimate });
  };
  const gates = getGates(c);
  if (!gates) return c.json({ error: "Forge is unavailable." }, 503);
  const prePass = !requested ? await deterministicPrePass(db, prompt, "", userId, "studio", false) : {};
  if (prePass.output) return zero({ result: prePass.output, blocks: parseResponseBlocks(prePass.output) }, 150);
  if (!requested && (skill === "attendance" || skill === "cgpa" || skill === "math" || skill === "study-cards" || !skill && intent === "PLAN_GRAPH")) {
    const deterministic = resolveDeterministicClause(skill === "attendance" || skill === "cgpa" ? `${skill} ${prompt}` : prompt, "student", gates.deterministic);
    if (deterministic) return zero({ result: deterministic, blocks: parseResponseBlocks(deterministic) }, 150);
    if (skill === "study-cards") {
      const blocks = parseResponseBlocks(formatStudyCards(prompt) ?? "").filter(block => ["DEF", "RULE", "EX"].includes(block.type));
      if (!blocks.length) return c.json({ error: "Paste one or more DEF|, RULE|, or EX| cards." }, 422);
      return zero({ result: blocks.map(block => `${block.type}|${block.content}`).join("\n"), blocks }, 150);
    }
    const math = !skill || skill === "math" ? parseMathRequest(prompt) : null;
    if (math || skill === "math") {
      if (!math) return c.json({ error: "Enter a valid math expression." }, 422);
      const result = await solveSymbolicMath(c, math);
      if (result.error) return c.json({ error: result.error }, result.status);
      return zero({ result: result.output }, 150);
    }
    if (skill === "attendance" || skill === "cgpa") return c.json({ error: "Enter the class counts or GPA and credit values to calculate." }, 422);
  }
  if (intent === "VERIFY") {
    const diagnostics = Object.entries(files).flatMap(([path, source]) => astQualityGate(path, source).map(message => ({ path, message })));
    const verification = diagnostics.length ? undefined : await runChecks(c.env, files, { testFile: typeof body.testFile === "string" ? body.testFile : undefined });
    if (verification && !verification.passed) diagnostics.push(...verification.errorDigest.map(message => ({ path: verification.stage, message })));
    return zero({ diagnostics, verification }, 80);
  }
  if (intent === "SCAFFOLD") return zero({ files: { ...templates[template], "KORTEXA.md": memory } }, 750);
  if (intent === "VAULT_HIT") {
    const normalized = prompt.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
    const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
    const { rows } = await db.query("SELECT code_json FROM forge_component_vault WHERE intent_hash = ? AND verified_count > 0", [hash]);
    if (!rows.length) return c.json({ error: "No verified component matched this intent." }, 404);
    const block = JSON.parse(rows[0].code_json) as { files?: Record<string, string> };
    if (!block.files || !Object.keys(block.files).length || Object.entries(block.files).some(([path, content]) => !isPath(path) || typeof content !== "string")) {
      return c.json({ error: "The verified component data is invalid." }, 503);
    }
    return zero({ files: block.files }, 450);
  }
  if (intent === "AST_SLICE") {
    const symbols = Object.fromEntries(Object.entries(files).filter(([path]) => path !== "KORTEXA.md").map(([path, source]) => [path, sliceSymbols(path, source)]));
    return zero({ symbols }, 160);
  }

  const path = body.filePath;
  if (intent !== "PLAN_GRAPH" && !isPath(path)) return c.json({ error: "A valid target filePath is required." }, 400);
  const rule = isPath(path) && body.permissions && Object.hasOwn(body.permissions, path) ? body.permissions[path] : undefined;
  const permission = isPath(path) ? checkEditPermission(path, rule) : "Allow";
  if (permission === "Hard Deny") return c.json({ error: "The workspace denies edits to this file." }, 403);
  if (permission === "Ask" && body.approved !== true) return c.json({ error: "Approve the file edit before running Forge." }, 409);

  let byok: ReturnType<typeof readBYOK>;
  try { byok = readBYOK(c); } catch { return c.json({ error: "Invalid BYOK provider or key." }, 400); }
  const repoHash = await sha256(JSON.stringify([projectKey, Object.entries(files).sort(([a], [b]) => a.localeCompare(b))]));
  const cache = intent === "AUTO_REPAIR" || byok ? {} : await deterministicPrePass(db, JSON.stringify([intent, path, prompt]), repoHash, userId, "studio");
  if (cache.cached) {
    try {
      const result = JSON.parse(cache.cached);
      return zero({ ...result, provider: "cache", latency_ms: Math.round(performance.now() - started) }, 150);
    } catch { /* Ignore corrupt cache rows. */ }
  }
  if (!byok) {
    const quota = await gates.rateLimit.getStatus(userId);
    if (!quota.available) return c.json({ error: "Quota is unavailable." }, 503);
    if (quota.locked || quota.tpd_remaining <= 0) return c.json({ error: "Quota exhausted or provider cooldown active." }, 429);
  }
  const projectMemory = (files["KORTEXA.md"] ?? memory).slice(0, 1800);
  const { rows: previousMemory } = projectKey ? await db.query("SELECT memory FROM forge_project_memory WHERE user_id = ? AND project_key = ?", [userId, projectKey]).catch(() => ({ rows: [] })) : { rows: [] };
  const repoMap = buildRankedRepoMap(files, prompt);
  const memoryContext = `Workspace rules: ${projectMemory}\nPrevious project notes: ${previousMemory[0]?.memory ?? ""}`;
  const context = files["Kortexa-context.md"]?.slice(0, 420) ?? "";
  const existing = isPath(path) && Object.hasOwn(files, path) ? files[path] : undefined;
  let request: string;
  const snippet = body.snippet;
  if (intent === "AUTO_REPAIR") {
    if (Object.keys(files).length || typeof snippet !== "string" || !snippet.trim() || snippet.length > 2400 || snippet.split("\n").length > 10
      || typeof body.trace !== "string" || !body.trace.trim() || body.trace.length > 300 || /[\r\n]/.test(body.trace)) {
      return c.json({ error: "Repair requires only a failing snippet of up to 10 lines and a single-line error trace." }, 400);
    }
    request = `Repair this snippet. Return only <<<<<<< SEARCH, =======, >>>>>>> REPLACE blocks with unique exact matches.\nError: ${body.trace}\n${snippet}`;
  } else if (intent === "PLAN_GRAPH") {
    request = `Return only a JSON array of up to six tasks with id, filePath, exports, imports (exact project paths), taskSummary. Use an acyclic file dependency graph.\nGoal: ${prompt}\n${memoryContext}\nSelected context: ${context}\nSymbols: ${repoMap}`;
  } else {
    request = `Task: ${prompt}\nTarget: ${path}\n${memoryContext}\nSelected context: ${context}\nSymbols: ${repoMap}\n${existing === undefined
      ? "Return only the complete new source file."
      : "Return only <<<<<<< SEARCH, =======, >>>>>>> REPLACE blocks with unique exact matches. Source excerpt:\n" + existing.slice(0, 2200)}`;
  }
  const saveCache = (value: Record<string, unknown>) => cache.key
    ? db.query("INSERT INTO prompt_cache (user_id, cache_key, payload) VALUES (?, ?, ?) ON CONFLICT(user_id, cache_key) DO UPDATE SET payload = excluded.payload, created_at = CURRENT_TIMESTAMP", [userId, cache.key, JSON.stringify(value)]).catch(() => undefined)
    : undefined;
  try {
    if (!byok && !await gates.rateLimit.markNovelLLMRequest(userId)) return c.json({ error: "Request cooldown active." }, 429);
    let tokens = 0;
    let routes = 0;
    let completionTokens: number | undefined;
    let metadata: { provider?: string; model?: string; alias?: string } = {};
    async function send(input: string, alias: "kortexa-fast" | "kortexa-coder", maxTokens: number) {
      if (!byok) {
        const quota = await gates!.rateLimit.getStatus(userId);
        if (!quota.available || quota.tpd_remaining <= 0) throw new Error("No quota remaining.");
      }
      const result = await gates!.llmRouter.route(userId, input, { byokProvider: byok ?? undefined, forcedAlias: alias, maxTokens, cooldownReserved: true, systemPrompt: FORGE_SYSTEM_PROMPT });
      metadata = { provider: result.provider, model: result.model, alias: result.alias };
      tokens += result.tokensUsed ?? 0;
      completionTokens = result.usage?.completion_tokens;
      routes += result.attempts ?? 1;
      if (byok && result.tokensUsed !== undefined) await recordBYOKUsage(db, userId, byok.id, result.tokensUsed).catch(() => undefined);
      return stripAnswerMarkers(result.output);
    }
    const usage = () => ({ intent, ...metadata, tokens_used: tokens, completion_tokens: completionTokens, tokens_saved: 0, latency_ms: Math.round(performance.now() - started) });
    if (intent === "PLAN_GRAPH") {
      const reviewers = await Promise.allSettled([
        send(`ExplorerAgent: name up to three relevant project paths only. Goal: ${prompt}\nSymbols: ${repoMap}`, "kortexa-fast", 80),
        send(`SpecAgent: list exactly three concise edge-case assertions. Goal: ${prompt}`, "kortexa-fast", 100),
      ]);
      const guidance = reviewers.flatMap(item => item.status === "fulfilled" ? [item.value.trim().slice(0, 400)] : []);
      const tasks = parsePlan(await send(`${request}\nReviewer notes (advisory): ${guidance.join("\n")}`, "kortexa-fast", budgets.PLAN_GRAPH));
      if (tasks.some(task => checkEditPermission(task.filePath) === "Hard Deny")) return c.json({ error: "Plan proposed a protected file." }, 422);
      await saveCache({ tasks });
      if (projectKey) await db.query("INSERT INTO forge_project_memory (user_id, project_key, memory) VALUES (?, ?, ?) ON CONFLICT(user_id, project_key) DO UPDATE SET memory = excluded.memory", [userId, projectKey, tasks.map(task => task.filePath).join(", ").slice(0, 700)]).catch(() => undefined);
      return c.json({ ...usage(), tasks });
    }
    const source = intent === "AUTO_REPAIR" ? snippet as string : existing;
    const filePath = path as string;
    if (projectKey && intent !== "AUTO_REPAIR") await db.query("INSERT INTO checkpoints (id, user_id, project_key, files_json) VALUES (?, ?, ?, ?)", [crypto.randomUUID(), userId, projectKey, JSON.stringify(files)]).catch(() => undefined);
    const verify = await executeVerifyAndRepairLoop(filePath, async diagnostics => {
      // A small file whose patch failed (would not apply, or broke the syntax): ask for the whole corrected file,
      // with the errors, instead of re-patching the original blind. This always lands cleanly.
      if (source !== undefined && diagnostics.length > 0 && intent !== "AUTO_REPAIR" && source.length <= 8000) {
        const problems = diagnostics.filter(line => !/SEARCH\/REPLACE/.test(line)).slice(0, 4);
        const full = await send(`Task: ${prompt}\nTarget: ${path}\n${memoryContext}\n${problems.length ? `Your last attempt failed these checks, so avoid them: ${problems.join("; ")}\n` : ""}Return only the complete updated file as valid TypeScript/TSX, with no commentary and no code fence.\nCurrent file:\n${source}`,
          "kortexa-coder", Math.min(2400, Math.ceil(source.length / 3) + 500));
        const content = full.trim().replace(/^```[^\n]*\n|\n?```$/g, "");
        if (/<<<<<<< SEARCH/.test(content)) return applySearchReplace(source, content);
        if (!content.trim()) throw new Error("Provider returned an empty valid file.");
        return { content, patch: `Rewrote ${path}` };
      }
      const instruction = diagnostics.length ? `${request}\nVerification errors:\n${diagnostics.join("\n")}` : request;
      const output = await send(instruction, "kortexa-coder", budgets[intent]);
      return source === undefined ? { content: output.trim().replace(/^```[^\n]*\n|\n```$/g, "") } : applySearchReplace(source, output);
    }, candidate => runChecks(c.env, candidate, { testFile: typeof body.testFile === "string" ? body.testFile : undefined }));
    await db.query("INSERT INTO router_telemetry (task_type, provider, model, attempts, verify_passed, total_tokens, latency_ms) VALUES (?, ?, ?, ?, ?, ?, ?)", [intent, metadata.provider ?? "unavailable", metadata.model ?? "unknown", routes, Number(Boolean(verify.change) && verify.attempts === 1), tokens, usage().latency_ms]).catch(() => undefined);
    if (!verify.change) return c.json({ error: "Verification failed. No changes were applied.", ...verify }, 422);
    await saveCache({ ...verify.change, filePath });
    return c.json({ ...usage(), ...verify.change, filePath, repair_diagnostics: verify.diagnostics, verification: verify.verification, verify_attempts: verify.attempts });
  } catch (error) {
    console.error(`Forge ${intent} failed:`, error instanceof Error ? error.message : String(error));
    return c.json({ error: "Forge could not produce a valid result. Try a smaller task or try again after the cooldown." }, 502);
  }
});
