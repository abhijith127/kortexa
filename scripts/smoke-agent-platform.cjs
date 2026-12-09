const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { createRequire } = require("node:module");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");

async function main() {
  const temporary = mkdtempSync(join(tmpdir(), "kortexa-platform-"));
  try {
    const frontend = createRequire(resolve("frontend/package.json"));
    const esbuild = createRequire(frontend.resolve("vite/package.json"))("esbuild");
    const output = join(temporary, "worker.cjs");
    await esbuild.build({ entryPoints: ["edge-api/src/index.ts"], outfile: output, bundle: true, platform: "node", format: "cjs" });
    const worker = require(output).default;
    const database = new DatabaseSync(":memory:");
    database.exec(readFileSync("db/schema.sql", "utf8"));
    for (const migration of ["0006_engineering_loop.sql", "0007_agent_platform.sql"]) {
      const sql = readFileSync(join("edge-api/migrations", migration), "utf8");
      database.exec(sql);
      database.exec(sql);
    }
    const env = {
      DB: { prepare(sql) {
        const statement = database.prepare(sql);
        return { all: async () => ({ results: statement.all() }), bind(...params) { return { all: async () => ({ results: statement.all(...params) }) }; } };
      } },
      SUPABASE_URL: "https://fixture-auth.example",
      SUPABASE_ANON_KEY: "fixture",
      GROQ_API_KEYS: "fixture",
    };
    let generated = 0;
    let calls = 0;
    globalThis.fetch = async (url, init) => {
      if (String(url).startsWith(env.SUPABASE_URL)) {
        const second = new Headers(init.headers).get("Authorization") === "Bearer second";
        return Response.json({ id: second ? "owner-two" : "owner-one", email: second ? "two@example.test" : "one@example.test", confirmed_at: "now" });
      }
      assert.match(String(url), /^https:\/\/api.groq.com\//);
      calls++;
      const sent = JSON.parse(init.body).messages.at(-1).content;
      const content = sent.startsWith("Create a grounded slides blueprint")
        ? JSON.stringify({ slides: [{ title: "Blueprint", bullets: ["Generated outline"] }] })
        : sent.startsWith("Use exact") ? ++generated === 1
        ? "<<<<<<< SEARCH\nexport const answer = 1;\n=======\nexport const answer = ;\n>>>>>>> REPLACE"
        : "<<<<<<< SEARCH\nexport const answer = 1;\n=======\nexport const answer = 2;\n>>>>>>> REPLACE"
        : "1. Inspect the file and verify the result.";
      return Response.json({ choices: [{ message: { content } }], usage: { total_tokens: 30, completion_tokens: 16 } });
    };
    const request = (path, body, owner = "first", method = body === undefined ? "GET" : "POST", byok = true) => worker.fetch(new Request("https://fixture.example" + path, {
      method, headers: { Authorization: "Bearer " + owner, "Content-Type": "application/json", ...(byok ? { "X-BYOK-Provider": "groq", "X-BYOK-Key": "fixture-key" } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), env);
    const send = async (...args) => {
      const response = await request(...args);
      const result = await response.json();
      assert.ok(response.ok, JSON.stringify(result));
      return result;
    };
    const workspace = await send("/workspaces", { name: "Smoke", mode: "forge", files: { "src/example.ts": "export const answer = 1;" } });
    const session = await send(`/workspaces/${workspace.id}/sessions`, { mode: "forge" });
    assert.equal((await request(`/session/${session.id}/audit`, undefined, "second")).status, 404);
    assert.equal((await request("/workspaces", { name: "Denied", files: { ".env": "private" } })).status, 400);
    const body = { workspaceId: workspace.id, sessionId: session.id };
    const turn = async (options, byok = true, sessionId = body.sessionId) => {
      const response = await request("/agent/stream", { ...body, sessionId, ...options }, "first", "POST", byok);
      assert.ok(response.ok, response.status);
      return (await response.text()).split("\n\n").filter(Boolean).map(block => {
        const event = /^event: (.+)$/m.exec(block)[1];
        return { event, data: JSON.parse(/^data: (.+)$/m.exec(block)[1]) };
      });
    };
    const arithmetic = await turn({ prompt: "1+2(2*5)+10" });
    assert.equal(arithmetic.at(-1).data.tokensUsed, 0);
    assert.match(arithmetic.at(-1).data.output, /31/);
    assert.equal(calls, 0);
    await send("/skills", { workspaceId: workspace.id, markdown: "---\nname: review-types\ndescription: review TypeScript source conventions\n---\nCheck the exported types." });
    await send("/plugins", { manifest: { name: "fixture-plugin", version: "1.0.1" } });
    const plan = await turn({ prompt: "/review-types", executionMode: "plan" });
    assert.ok(plan.some(event => event.event === "skill_loaded"));
    assert.ok(plan.some(event => event.event === "token_meter"));
    const natural = await turn({ prompt: "Review TypeScript source conventions in this workspace", executionMode: "plan" });
    assert.ok(natural.some(event => event.event === "skill_loaded"));
    await send("/skills/reload", {});
    await send("/hooks", { workspaceId: workspace.id, event: "PreToolUse", matcher: "src/example.ts", decision: "ask" });
    await send("/hooks", { workspaceId: workspace.id, event: "PostEdit", matcher: "src/example.ts", decision: "allow" });
    const edited = await turn({ prompt: "Change answer to 2", executionMode: "agent", filePath: "src/example.ts", approved: true });
    assert.equal(edited.find(event => event.event === "verify_status").data.attempts, 2);
    assert.ok(edited.some(event => event.event === "hook_event" && event.data.event === "PostEdit"));
    const point = edited.find(event => event.event === "checkpoint_created").data;
    const rewind = await send(`/checkpoints/${point.id}/rewind`, {});
    assert.equal(rewind.files["src/example.ts"], "export const answer = 1;");
    const compact = await send(`/session/${session.id}/compact`, {});
    assert.match(compact.summary, /^COMPACTED_SESSION_STATE/);
    const slides = await send("/artifacts/render", { sessionId: session.id, title: "Verification", kind: "slides", spec: { slides: [{ title: "Results", bullets: ["Patched and verified"] }] } });
    assert.match(slides.content_text, /Patched and verified/);
    const generatedSlides = await send("/artifacts/render", { sessionId: session.id, title: "Blueprint", kind: "slides", prompt: "Show one result slide." });
    assert.match(generatedSlides.content_text, /Generated outline/);
    const cacheOne = await send(`/workspaces/${workspace.id}/sessions`, { mode: "forge" });
    const cacheTwo = await send(`/workspaces/${workspace.id}/sessions`, { mode: "forge" });
    const firstPlan = await turn({ prompt: "Plan a refactor of example.ts", executionMode: "plan" }, false, cacheOne.id);
    assert.ok(firstPlan.at(-1).data.tokensUsed > 0);
    const beforeCache = calls;
    const cached = await turn({ prompt: "Plan a refactor of example.ts", executionMode: "plan" }, false, cacheTwo.id);
    assert.equal(cached.at(-1).data.tokensUsed, 0);
    assert.equal(calls, beforeCache);
    assert.ok(cached.some(event => event.event === "deterministic_hit" && event.data.cache));
    console.log("PASS workspace isolation, zero-token arithmetic, skills, manifest import, hooks, retry, rewind, audit context, and slide spec rendering.");
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
