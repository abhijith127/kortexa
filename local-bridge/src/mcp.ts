import { spawn } from "node:child_process";
import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

type Policy = "Allow" | "Ask" | "Hard Deny";
type Definition = { enabled?: boolean; command?: string; args?: string[]; url?: string; permissions?: Record<string, Policy>; permissionDefault?: Policy };
type Tool = { name: string; description?: string; inputSchema?: unknown };
type RPC = (method: string, params: object, notification?: boolean) => Promise<unknown>;
const cachedTools = new Map<string, { tools: Tool[]; expires: number }>();
const disabledTools = new Set<string>();
const pending = new Map<string, Promise<Tool[]>>();
const limit = 128000;

async function definitions(root: string) {
  try {
    const file = join(root, ".mcp.json");
    const info = await lstat(file);
    if (!info.isFile() || info.size > limit) return {};
    const entries = JSON.parse(await readFile(file, "utf8")).mcpServers as Record<string, Definition> | undefined;
    const approved = (process.env.KORTEXA_MCP_SERVERS ?? "").split(",").map(s => s.trim());
    return Object.fromEntries(Object.entries(entries ?? {}).filter(([name, definition]) =>
      approved.includes(name) && definition && definition.enabled !== false).slice(0, 12));
  } catch { return {}; }
}

const toolKey = (name: string, tool: string) => JSON.stringify([name, tool]);
const policy = (config: Definition, tool: string): Policy => config.permissions?.[tool] ?? config.permissionDefault ?? "Ask";

function stdio(root: string, config: Definition) {
  if (!config.command || !Array.isArray(config.args ?? []) || config.args?.some(arg => typeof arg !== "string")) throw Error("Invalid stdio configuration");
  const child = spawn(config.command, config.args ?? [], { cwd: root, shell: false, detached: process.platform !== "win32",
    env: { PATH: process.env.PATH, LANG: process.env.LANG, HOME: process.env.HOME }, stdio: ["pipe", "pipe", "ignore"] });
  let next = 0;
  let buffered = 0;
  const replies = new Map<number, (value: unknown) => void>();
  const lines = createInterface({ input: child.stdout });
  const close = () => {
    lines.close();
    if (child.pid && process.platform !== "win32") {
      try { process.kill(-child.pid, "SIGKILL"); } catch { /* Already stopped. */ }
    } else child.kill("SIGKILL");
    for (const reply of replies.values()) reply({ error: true });
    replies.clear();
  };
  child.on("error", close);
  child.stdout.on("data", chunk => { buffered += chunk.length; if (buffered > limit) close(); });
  child.stdin.on("error", close);
  child.once("exit", close);
  lines.on("line", line => {
    try {
      const message = JSON.parse(line);
      if (typeof message.id === "number") {
        replies.get(message.id)?.(message);
        replies.delete(message.id);
      }
    } catch { /* Ignore non-protocol output. */ }
  });
  const rpc: RPC = async (method, params, notification) => {
    const id = ++next;
    const response = notification ? Promise.resolve({}) : new Promise(resolve => replies.set(id, resolve));
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...(notification ? {} : { id }), method, params }) + "\n");
    const value = await response as { result?: unknown; error?: unknown };
    if (value.error) throw Error("MCP request failed");
    return value.result;
  };
  return { rpc, close };
}

function http(config: Definition, signal: AbortSignal) {
  const url = new URL(config.url!);
  if (url.username || url.password || !(url.protocol === "https:" || url.protocol === "http:" && url.hostname === "127.0.0.1")) throw Error("Unsupported MCP endpoint");
  let session: string | null = null;
  let next = 0;
  const rpc: RPC = async (method, params, notification) => {
    const id = ++next;
    const response = await fetch(url, { method: "POST", signal, redirect: "error",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-03-26", ...(session ? { "Mcp-Session-Id": session } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", ...(notification ? {} : { id }), method, params }) });
    if (!response.ok) throw Error("MCP transport failed");
    session = response.headers.get("Mcp-Session-Id") ?? session;
    if (notification) { await response.body?.cancel(); return; }
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    const streaming = response.headers.get("Content-Type")?.includes("text/event-stream");
    let buffer = "", size = 0;
    try {
      while (reader) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > limit) throw Error("MCP response exceeded limit");
        buffer += decoder.decode(part.value, { stream: true }).replace(/\r/g, "");
        if (streaming && buffer.includes("\n\n")) {
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";
          for (const event of events) {
            const data = event.split("\n").filter(line => line.startsWith("data:")).map(line => line.slice(5)).join("\n");
            if (!data.trim()) continue;
            const message = JSON.parse(data);
            if (message.id !== id) continue;
            if (message.error) throw Error("MCP request failed");
            return message.result;
          }
        }
      }
      const message = JSON.parse(buffer + decoder.decode());
      if (message.id !== id || message.error) throw Error("MCP request failed");
      return message.result;
    } finally { await reader?.cancel().catch(() => undefined); }
  };
  return { rpc, close: () => {} };
}

async function useServer<T>(root: string, config: Definition, action: (rpc: RPC) => Promise<T>) {
  const controller = new AbortController();
  const connection = config.command ? stdio(root, config) : http(config, controller.signal);
  const timer = setTimeout(() => { controller.abort(); connection.close(); }, 6500);
  try {
    await connection.rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "kortexa-bridge", version: "1.0.0" } });
    await connection.rpc("notifications/initialized", {}, true);
    return await action(connection.rpc);
  } finally { clearTimeout(timer); connection.close(); }
}

async function readTools(root: string, name: string, config: Definition) {
  const key = JSON.stringify([name, config]);
  const saved = cachedTools.get(key);
  if (saved && saved.expires > Date.now()) return saved.tools;
  const existing = pending.get(key);
  if (existing) return existing;
  const task = useServer(root, config, async rpc => {
    const result = await rpc("tools/list", {}) as { tools?: Tool[] };
    const tools = (Array.isArray(result?.tools) ? result.tools : []).filter(tool => typeof tool?.name === "string").slice(0, 60);
    cachedTools.set(key, { tools, expires: Date.now() + 60000 });
    return tools;
  });
  pending.set(key, task);
  try { return await task; } finally { pending.delete(key); }
}

export async function listServers(root: string) {
  return Promise.all(Object.entries(await definitions(root)).map(async ([name, config]) => {
    try {
      const tools = await readTools(root, name, config);
      return { name, connected: true, tools: tools.map(tool => ({ name: tool.name, description: tool.description?.slice(0, 300),
        permission: policy(config, tool.name), enabled: policy(config, tool.name) !== "Hard Deny" && !disabledTools.has(toolKey(name, tool.name)) })) };
    } catch { return { name, connected: false, tools: [] }; }
  }));
}

export async function setToolEnabled(root: string, name: string, tool: string, enabled: boolean) {
  const servers = await definitions(root);
  const config = Object.hasOwn(servers, name) ? servers[name] : undefined;
  if (!config || !["Allow", "Ask"].includes(policy(config, tool))) return false;
  if (!(await readTools(root, name, config).catch(() => [])).some(entry => entry.name === tool)) return false;
  if (enabled) disabledTools.delete(toolKey(name, tool));
  else disabledTools.add(toolKey(name, tool));
  return true;
}

export async function callTool(root: string, name: string, tool: string, args: object, approved: boolean) {
  const servers = await definitions(root);
  const config = Object.hasOwn(servers, name) ? servers[name] : undefined;
  const decision = config && policy(config, tool);
  if (!config || disabledTools.has(toolKey(name, tool)) || (decision !== "Allow" && !(decision === "Ask" && approved))) {
    return { ok: false, denied: true, error: "MCP tool is denied, disabled, or awaiting approval." };
  }
  try {
    if (!(await readTools(root, name, config)).some(entry => entry.name === tool)) return { ok: false, denied: true, error: "Unknown tool." };
    const result = await useServer(root, config, rpc => rpc("tools/call", { name: tool, arguments: args }));
    return { ok: true, result };
  } catch { return { ok: false, error: "The MCP tool could not complete." }; }
}
