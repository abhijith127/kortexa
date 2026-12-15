import { requestUpgrade } from "../../billing/usePlan";
import { kortiEvent } from "./kortiEvents";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const bridgeEndpoint = "http://localhost:4317/mcp";
const appLinks = { vscode: "vscode://", obsidian: "obsidian://" } as const;

export type LocalAction =
  | { kind: "launch"; target: string; url: string }
  | { kind: "bridge"; target: string; tool: "status" | "open_app"; args: { app?: keyof typeof appLinks } };

export function parseLocalAction(prompt: string): LocalAction | null {
  const command = prompt.trim();
  const app = /^@app\s+open\s+(vscode|obsidian)$/i.exec(command)?.[1]?.toLowerCase() as keyof typeof appLinks | undefined;
  if (app) return { kind: "launch", target: app === "vscode" ? "Visual Studio Code" : "Obsidian", url: appLinks[app] };
  const shortcut = /^@app\s+run\s+shortcut\s+"([^"\r\n]{1,100})"$/i.exec(command);
  if (shortcut) return { kind: "launch", target: `Shortcuts · ${shortcut[1]}`, url: `shortcuts://run-shortcut?name=${encodeURIComponent(shortcut[1])}` };
  const email = /^@app\s+(?:compose|mailto)\s+([a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,})$/i.exec(command)?.[1];
  if (email) return { kind: "launch", target: `Mail draft · ${email}`, url: `mailto:${encodeURIComponent(email)}` };
  if (/^@system\s+(?:bridge\s+)?status$/i.test(command)) return { kind: "bridge", target: "Local App Bridge", tool: "status", args: {} };
  const bridgeApp = /^@system\s+open\s+(vscode|obsidian)$/i.exec(command)?.[1]?.toLowerCase() as keyof typeof appLinks | undefined;
  if (bridgeApp) return { kind: "bridge", target: bridgeApp === "vscode" ? "Visual Studio Code via App Bridge" : "Obsidian via App Bridge", tool: "open_app", args: { app: bridgeApp } };
  return null;
}

async function callBridge(action: Extract<LocalAction, { kind: "bridge" }>) {
  const signal = AbortSignal.timeout(4000);
  const headers = new Headers({ "Content-Type": "application/json", Accept: "application/json, text/event-stream" });
  async function send(body: object) {
    const response = await fetch(bridgeEndpoint, { method: "POST", credentials: "omit", redirect: "error", signal, headers,
      body: JSON.stringify({ jsonrpc: "2.0", ...body }) });
    if (!response.ok) throw new Error(`App Bridge returned HTTP ${response.status}.`);
    const session = response.headers.get("Mcp-Session-Id");
    if (session) headers.set("Mcp-Session-Id", session);
    if (response.status === 202 || response.status === 204) return null;
    if (response.headers.get("content-type")?.includes("text/event-stream") && response.body) {
      const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      try {
        const id = "id" in body ? body.id : undefined;
        for (;;) {
          const { value, done } = await stream.read();
          if (done) break;
          pending += value.replace(/\r\n/g, "\n");
          if (pending.length > 65536) throw new Error("App Bridge response exceeded the size limit.");
          let boundary: number;
          while ((boundary = pending.indexOf("\n\n")) >= 0) {
            const payload = pending.slice(0, boundary).split("\n").filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).join("\n");
            pending = pending.slice(boundary + 2);
            if (payload) {
              const message = JSON.parse(payload);
              if (message.id === id && id !== undefined) return message;
            }
          }
        }
      } finally { void stream.cancel().catch(() => undefined); }
      throw new Error("App Bridge did not return a response.");
    }
    return response.json();
  }

  const initialized = await send({ id: 1, method: "initialize", params: {
    protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "Kortexa OS", version: "1.0" },
  } });
  if (initialized?.error || typeof initialized?.result?.protocolVersion !== "string") throw new Error("App Bridge initialization failed.");
  headers.set("MCP-Protocol-Version", initialized.result.protocolVersion);
  await send({ method: "notifications/initialized" });
  const result = await send({ id: 2, method: "tools/call", params: { name: action.tool, arguments: action.args } });
  if (result?.error || result?.result?.isError || !result?.result) throw new Error("The App Bridge tool failed.");
  return `App Bridge returned success for ${action.tool}.`;
}

export function useActionGate(plan: "free" | "pro" | "max" = "free") {
  const [action, setAction] = useState<LocalAction>();
  const [bridgeState, setBridgeState] = useState<"idle" | "checking" | "online" | "unavailable">("idle");
  const [notice, setText] = useState("");
  const [noticeTone, setTone] = useState<"info" | "ok" | "error">("info");
  const setNotice = (text: string, tone: "info" | "ok" | "error" = "info") => { setText(text); setTone(tone); };
  const approved = useRef(new Set<string>());

  async function execute(next: LocalAction) {
    // Acting in local apps through the App Bridge is part of Kortexa Max.
    if (next.kind === "bridge" && plan !== "max") {
      setNotice("The App Bridge is part of Kortexa Max.");
      requestUpgrade({ feature: "agent_bridge", plan: "max" });
      return;
    }
    kortiEvent("action-checkpoint", next.target);
    setNotice(next.kind === "launch" ? `Launch requested for ${next.target}. Your browser or OS handles the handoff.` : "Checking the local App Bridge…");
    try {
      if (next.kind === "bridge") { setBridgeState("checking"); setNotice(await callBridge(next), "ok"); setBridgeState("online"); }
      else {
        // A native protocol navigation cannot confirm the external app opened.
        const link = document.createElement("a");
        link.href = next.url;
        link.rel = "noreferrer";
        document.body.append(link);
        link.click();
        link.remove();
      }
    } catch (error) {
      if (next.kind === "bridge") setBridgeState("unavailable");
      setNotice(error instanceof TypeError ? "Could not reach the App Bridge on localhost." :
        error instanceof Error ? error.message : "The action could not be completed.", "error");
    }
  }

  return {
    action,
    notice,
    noticeTone,
    bridgeState,
    request(prompt: string) {
      if (!/^\s*@(app|system)\b/i.test(prompt)) return false;
      const next = parseLocalAction(prompt);
      if (!next) { setNotice('Supported commands include @app open vscode, @app open obsidian, @app run shortcut "Name", @app compose address@example.com, @system status, and @system open vscode.'); return true; }
      if (approved.current.has(JSON.stringify(next))) void execute(next);
      else setAction(next);
      return true;
    },
    decide(scope: "once" | "session" | "deny") {
      if (!action) return;
      if (scope === "deny") setNotice("Action denied.");
      else {
        if (scope === "session") approved.current.add(JSON.stringify(action));
        void execute(action);
      }
      setAction(undefined);
    },
    reset() { approved.current.clear(); setAction(undefined); setNotice(""); setBridgeState("idle"); },
  };
}

export function ActionGate({ action, decide }: { action: LocalAction; decide: ReturnType<typeof useActionGate>["decide"] }) {
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const buttons = Array.from(dialog.current?.querySelectorAll("button") ?? []);
    buttons[0]?.focus();
    return () => { if (previous instanceof HTMLElement && previous.isConnected) requestAnimationFrame(() => previous.focus()); };
  }, [action]);

  return createPortal(<div className="modal-backdrop action-gate-backdrop"><section ref={dialog} role="dialog" aria-modal="true"
    aria-labelledby="action-gate-title" className="modal-panel action-gate-panel" onKeyDown={event => {
      if (event.key === "Escape") { event.stopPropagation(); decide("deny"); }
      if (event.key !== "Tab") return;
      const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      event.preventDefault();
      buttons[(current + buttons.length + (event.shiftKey ? -1 : 1)) % buttons.length]?.focus();
    }}>
    <h2 id="action-gate-title">Allow this action?</h2>
    <p className="action-gate-target">{action.target}</p>
    <dl><dt>Action</dt><dd>{action.kind === "launch" ? "Request OS app launch" : `Call MCP ${action.tool}`}</dd>
      <dt>Exact request</dt><dd><code>{action.kind === "launch" ? action.url : `${bridgeEndpoint} · tools/call(${action.tool}, ${JSON.stringify(action.args)})`}</code></dd>
      <dt>Session scope</dt><dd>This exact request during the current signed-in session.</dd></dl>
    <footer><button type="button" data-choice="deny" onClick={() => decide("deny")}>Deny</button><button type="button" data-choice="once" onClick={() => decide("once")}>Allow once</button>
      <button type="button" data-choice="session" onClick={() => decide("session")}>Allow for session</button></footer>
  </section></div>, document.body);
}
