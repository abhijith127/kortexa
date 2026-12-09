// @ts-check
import { spawn } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { realpathSync } from "node:fs";

const [directory, ...enabledScripts] = process.argv.slice(2);
if (!directory || enabledScripts.some(name => !["typecheck", "lint", "test", "build"].includes(name))) {
  console.error("Usage: node bridge/index.mjs <trusted-workspace-directory> [typecheck lint test build]");
  process.exit(1);
}
const root = realpathSync(directory);
const token = randomBytes(32).toString("hex");
const origin = process.env.KORTEXA_BRIDGE_ORIGIN ?? "http://localhost:5173";
const port = Number(process.env.KORTEXA_BRIDGE_PORT ?? 8790);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Invalid loopback bridge port.");
const limit = 32000;
let busy = false;

const server = createServer((request, response) => {
  const requestOrigin = request.headers.origin;
  if (requestOrigin && requestOrigin !== origin) { response.writeHead(403).end(); return; }
  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Access-Control-Allow-Headers", "Authorization");
  response.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (request.method === "OPTIONS") { response.writeHead(204).end(); return; }
  const authorization = Buffer.from(request.headers.authorization ?? "");
  const expected = Buffer.from("Bearer " + token);
  if (authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) { response.writeHead(401).end(); return; }
  const git = /^\/git\/(status|diff)$/.exec(request.url ?? "")?.[1];
  const script = /^\/verify\/(typecheck|lint|test|build)$/.exec(request.url ?? "")?.[1];
  if (request.method !== "POST" || (!git && (!script || !enabledScripts.includes(script)))) { response.writeHead(404).end(); return; }
  if (busy) { response.writeHead(409).end(); return; }
  busy = true;
  const start = performance.now();
  const env = { PATH: process.env.PATH, LANG: process.env.LANG, CI: "true" };
  const gitArgs = git === "status" ? ["status", "--short", "--branch", "--untracked-files=no"]
    : ["diff", "--no-ext-diff", "--no-textconv", "HEAD", "--", ".", ":(exclude,glob)**/.env*", ":(exclude,glob)**/.dev.vars*", ":(exclude,glob)**/*.pem", ":(exclude,glob)**/*.key"];
  const child = spawn(git ? "git" : "pnpm", git ? ["--no-pager", ...gitArgs] : ["run", script ?? ""], { cwd: root, env, shell: false, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
  const streaming = request.headers.accept === "application/x-ndjson";
  if (streaming) {
    response.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" });
    response.flushHeaders();
  }
  const emit = (/** @type {object} */ event) => {
    if (streaming && !response.destroyed) response.write(JSON.stringify(event) + "\n");
  };
  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  let stdout = "", stderr = "";
  let timedOut = false;
  const stop = () => {
    if (child.pid && process.platform !== "win32") {
      try { process.kill(-child.pid, "SIGKILL"); } catch { /* Process already exited. */ }
    } else child.kill("SIGKILL");
  };
  const timeout = setTimeout(() => { timedOut = true; stop(); }, 60_000);
  child.stdout?.on("data", chunk => { stdout = (stdout + String(chunk)).slice(-limit); emit({ stream: "stdout", text: String(chunk) }); });
  child.stderr?.on("data", chunk => { stderr = (stderr + String(chunk)).slice(-limit); emit({ stream: "stderr", text: String(chunk) }); });
  child.on("error", error => { stderr = error.message.slice(0, 300); });
  response.on("close", () => { if (!response.writableFinished) stop(); });
  child.on("close", code => {
    clearTimeout(timeout);
    busy = false;
    if (response.destroyed) return;
    const result = { stdout, stderr, exitCode: code, timedOut, durationMs: Math.round(performance.now() - start) };
    if (streaming) { emit({ result }); response.end(); }
    else response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(result));
  });
});
server.listen(port, "127.0.0.1", () => {
  console.log(`Kortexa verifier ready at http://127.0.0.1:${port}`);
  console.log("Session token:", token);
});
