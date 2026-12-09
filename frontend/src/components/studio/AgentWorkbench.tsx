import { useEffect, useRef, useState } from "react";
import { apiFetch, readApiError } from "../../auth/supabase";
import { checkEditPermission } from "../../../../edge-api/src/agent/permissions";
import { applySearchReplace } from "../../../../edge-api/src/forge/patch";
import type { ForgeFiles } from "./useForge";

type Trace = { event: string; data: Record<string, unknown> };
type Registry = "skills" | "plugins" | "hooks" | "mcp" | "memory";
type Entry = { id: string; name?: string; slug?: string; content?: string; event?: string; enabled?: number; tools_json?: string };
type SavedSession = { workspaceId: string; sessionId: string };
const registries: Registry[] = ["skills", "plugins", "hooks", "mcp", "memory"];
const errorMessage = (cause: unknown) => cause instanceof Error ? cause.message : "Request failed.";

async function json<T>(path: string, method = "GET", body?: unknown, headers?: Record<string, string>): Promise<T> {
  const response = await apiFetch("/api" + path, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }) });
  if (!response.ok) throw Error(await readApiError(response, "Platform request failed."));
  return response.json() as Promise<T>;
}

async function readTrace(response: Response, append: (item: Trace) => void) {
  if (!response.ok || !response.body) throw Error(await readApiError(response, "Agent stream failed."));
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let buffer = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) return;
    buffer += decoder.decode(chunk.value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      if (event && data) append({ event, data: JSON.parse(data) });
    }
  }
}

export function AgentWorkbench({ accountId, projectIndex, name, files, disabled, headers, action, onApply, onTrace }: {
  accountId: string; projectIndex: number; name: string; files: ForgeFiles; disabled: boolean;
  onTrace?: (trace: Trace) => void;
  headers?: Record<string, string>; action?: { target: string; nonce: number }; onApply: (changes: ForgeFiles, baseline: ForgeFiles, patch?: string) => void;
}) {
  const store = `kortexa-agent:${accountId}:${projectIndex}:${name}`;
  const [session, setSession] = useState<SavedSession>(() => {
    try { return JSON.parse(localStorage.getItem(store) ?? "{}") as SavedSession; } catch { return {} as SavedSession; }
  });
  const [preset, setPreset] = useState("general");
  const [executionMode, setExecutionMode] = useState<"plan" | "agent">("plan");
  const [prompt, setPrompt] = useState("");
  const [filePath, setFilePath] = useState("");
  const [approved, setApproved] = useState(false);
  const [events, setEvents] = useState<Trace[]>([]);
  const [registry, setRegistry] = useState<Registry>("skills");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [raw, setRaw] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [bridgeToken, setBridgeToken] = useState("");
  const [bridgeOutput, setBridgeOutput] = useState("");
  const [checkpoints, setCheckpoints] = useState<{ id: string; label: string }[]>([]);
  const [artifactKind, setArtifactKind] = useState("slides");
  const [artifactSpec, setArtifactSpec] = useState("");
  const [artifactBrief, setArtifactBrief] = useState("");
  const [slideIndex, setSlideIndex] = useState(0);
  const [artifact, setArtifact] = useState<{ content_text: string; mime_type: string; structured_spec?: { slides?: { title: string; bullets?: string[] }[] } }>();
  const panel = useRef<HTMLDetailsElement>(null);
  const extensionPanel = useRef<HTMLDetailsElement>(null);
  const seenAction = useRef<number>();
  const controller = useRef<AbortController>();
  const baseline = useRef<ForgeFiles>(files);
  useEffect(() => () => controller.current?.abort(), []);
  const active = events.at(-1);
  const diff = [...events].reverse().find(item => item.event === "diff_hunk");
  const meter = [...events].reverse().find(item => item.event === "token_meter");
  const blocked = disabled || busy;
  const slides = artifact?.structured_spec?.slides;
  const slide = slides?.[slideIndex];
  function createArtifact(generate: boolean) {
    void act(async () => {
      const current = await connect();
      setSlideIndex(0);
      setArtifact(await json("/artifacts/render", "POST", { sessionId: current.sessionId, kind: artifactKind, title: name,
        ...(generate ? { prompt: artifactBrief } : { spec: JSON.parse(artifactSpec) }) }, generate ? headers : undefined));
    });
  }

  async function act(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try { await action(); } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function connect(force = false) {
    if (session.sessionId && !force) return session;
    const shareable = Object.fromEntries(Object.entries(files).filter(([path]) => checkEditPermission(path) === "Allow"));
    const workspace = await json<{ id: string }>("/workspaces", "POST", { name, mode: "forge", files: shareable, preset });
    const created = await json<{ id: string }>(`/workspaces/${workspace.id}/sessions`, "POST", { title: name, mode: "forge" });
    const next = { workspaceId: workspace.id, sessionId: created.id };
    localStorage.setItem(store, JSON.stringify(next));
    setSession(next);
    baseline.current = files;
    return next;
  }

  function run() {
    void act(async () => {
      const current = await connect();
      const abort = new AbortController();
      controller.current = abort;
      setEvents([]);
      baseline.current = files;
      try {
        const response = await apiFetch("/api/agent/stream", {
          method: "POST", signal: abort.signal, headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ ...current, prompt, executionMode, filePath, approved }),
        });
        await readTrace(response, event => { setEvents(items => [...items, event]); onTrace?.(event); });
        setCheckpoints(await json(`/session/${current.sessionId}/checkpoints`));
      } finally { controller.current = undefined; setApproved(false); }
    });
  }

  useEffect(() => {
    if (!action || seenAction.current === action.nonce) return;
    seenAction.current = action.nonce;
    if (panel.current) panel.current.open = true;
    panel.current?.scrollIntoView({ block: "nearest" });
    if (action.target === "plan" || action.target === "agent") setExecutionMode(action.target);
    if (action.target === "extensions" && extensionPanel.current) extensionPanel.current.open = true;
    if (!session.sessionId || disabled) return;
    if (action.target === "checkpoints") void act(async () => setCheckpoints(await json(`/session/${session.sessionId}/checkpoints`)));
    if (action.target === "audit") void act(async () => {
      const items = await json<Record<string, unknown>[]>(`/session/${session.sessionId}/audit`);
      setEvents(items.map(data => ({ event: String(data.stage), data })));
    });
    if (action.target === "compact") void act(async () => {
      const summary = await json<Record<string, unknown>>(`/session/${session.sessionId}/compact`, "POST");
      setEvents(items => [...items, { event: "compact", data: summary }]);
    });
  }, [action, disabled, session.sessionId]);

  async function loadRegistry(scope = registry) {
    setEntries(await json<Entry[]>(`/${scope}?workspaceId=${session.workspaceId ?? ""}`));
  }

  function saveEntry() {
    void act(async () => {
      const source = registry === "skills" ? { markdown: raw } : registry === "plugins" ? { manifest: JSON.parse(raw) }
        : registry === "memory" ? { content: raw, tier: session.workspaceId ? "project" : "long_term" }
        : JSON.parse(raw) as Record<string, unknown>;
      await json(`/${registry}`, "POST", { ...source, workspaceId: session.workspaceId });
      setRaw("");
      await loadRegistry();
    });
  }

  return <details ref={panel} className="forge-glass platform-workbench">
    <summary>Agent Workbench</summary>
    <div className="forge-command-actions">
      <label>Workspace preset <select value={preset} onChange={event => setPreset(event.target.value)}>
        <option value="general">General</option><option value="student_lab">Student lab</option><option value="agency_client">Agency client</option>
      </select></label>
      <button type="button" disabled={blocked} onClick={() => void act(async () => { await connect(true); setEvents([]); setCheckpoints([]); })}>Save project to a new session</button>
      <label>Execution <select value={executionMode} onChange={event => setExecutionMode(event.target.value === "agent" ? "agent" : "plan")}>
        <option value="plan">Plan</option><option value="agent">Agent</option>
      </select></label>
      {executionMode === "agent" && <>
        <label>Target file <select value={filePath} onChange={event => { setFilePath(event.target.value); setApproved(false); }}>
          <option value="">Select a file</option>
          {Object.keys(files).filter(path => checkEditPermission(path) === "Allow").map(path => <option key={path}>{path}</option>)}
        </select></label>
        <label><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} /> Approve editing the selected file in this turn</label>
      </>}
    </div>
    <label>Agent prompt <textarea value={prompt} onChange={event => setPrompt(event.target.value)} maxLength={8000} placeholder="Describe the task or type /compact" /></label>
    <div className="forge-command-actions">
      <button type="button" onClick={run} disabled={blocked || !prompt.trim() || executionMode === "agent" && (!approved || !filePath)}>Run turn</button>
      <button type="button" disabled={!busy} onClick={() => controller.current?.abort()}>Stop stream</button>
      <button type="button" disabled={blocked || !session.sessionId} onClick={() => void act(async () => {
        const result = await json<{ summary: string }>(`/session/${session.sessionId}/compact`, "POST");
        setEvents(items => [...items, { event: "compact", data: result }]);
      })}>/compact</button>
      <button type="button" disabled={blocked || !session.sessionId} onClick={() => void act(async () => {
        const result = await json<Record<string, unknown>[]>(`/session/${session.sessionId}/audit`);
        setEvents(result.map(data => ({ event: String(data.stage), data })));
      })}>Audit trace</button>
    </div>
    {meter && <p>Estimated context {String(meter.data.total)} / {String(meter.data.window)} tokens</p>}
    {active && <section aria-label="Agent trace" aria-live="polite">
      {events.map(({ event, data }, index) => <details key={index} open={index === events.length - 1}>
        <summary>{event.replaceAll("_", " ")}</summary><pre>{typeof data.output === "string" ? data.output : JSON.stringify(data, null, 2)}</pre>
      </details>)}
    </section>}
    {diff && typeof diff.data.path === "string" && typeof diff.data.content === "string" && <button type="button" disabled={blocked} onClick={() => {
      const path = String(diff.data.path);
      try {
        if (typeof diff.data.patch !== "string" || files[path] !== baseline.current[path]) throw Error("The selected file changed after this turn.");
        const local = applySearchReplace(files[path] ?? "", diff.data.patch);
        if (local.content !== diff.data.content) throw Error("The cloud workspace and Studio source differ.");
        onApply({ [path]: local.content }, baseline.current, local.patch);
      } catch (cause) { setError(errorMessage(cause)); }
    }}>Apply patch to Studio files</button>}
    {checkpoints.map(point => <button key={point.id} type="button" disabled={blocked} onClick={() => void act(async () => {
      const restored = await json<{ files: ForgeFiles }>(`/checkpoints/${point.id}/rewind`, "POST");
      setEvents([{ event: "rewind", data: { checkpoint: point.label, files: Object.keys(restored.files) } }]);
      onApply(restored.files, files);
    })}>Rewind: {point.label}</button>)}
    <details ref={extensionPanel}>
      <summary>Extensions & Memory</summary>
      <div className="forge-command-actions">
        {registries.map(item => <button key={item} type="button" disabled={blocked} aria-pressed={registry === item} onClick={() => {
          setRegistry(item); setEntries([]); setRaw(""); void act(() => loadRegistry(item));
        }}>{item}</button>)}
        <button type="button" disabled={blocked} onClick={() => void act(() => loadRegistry())}>Refresh</button>
      </div>
      <label>{registry === "skills" ? "Paste SKILL.md" : registry === "plugins" ? "Paste plugin.json" : registry === "memory" ? "Memory text" : "Configuration JSON"}
        <textarea value={raw} onChange={event => setRaw(event.target.value)} />
      </label>
      <button type="button" disabled={blocked || !raw.trim()} onClick={saveEntry}>Save entry</button>
      {entries.map(entry => <div key={entry.id} className="forge-command-actions">
        <span>{entry.name ?? entry.slug ?? entry.event ?? entry.content}</span>
        {entry.enabled !== undefined && <button type="button" disabled={blocked} onClick={() => void act(async () => { await json(`/${registry}/${entry.id}`, "PATCH", { enabled: !entry.enabled }); await loadRegistry(); })}>{entry.enabled ? "Disable" : "Enable"}</button>}
        {registry === "mcp" && <button type="button" disabled={blocked} onClick={() => void act(async () => { await json(`/mcp/${entry.id}/discover`, "POST"); await loadRegistry(); })}>Discover tools</button>}
        {entry.tools_json && <pre>{entry.tools_json}</pre>}
        <button type="button" disabled={blocked} onClick={() => void act(async () => { await json(`/${registry}/${entry.id}`, "DELETE"); await loadRegistry(); })}>Remove</button>
      </div>)}
    </details>
    <details>
      <summary>Structured artifacts</summary>
      <label>Kind <select value={artifactKind} onChange={event => { setArtifactKind(event.target.value); setArtifact(undefined); }}>
        {["slides", "diagram", "image_spec", "video_spec", "report", "dataset", "code"].map(kind => <option key={kind}>{kind}</option>)}
      </select></label>
      <label>Specification JSON <textarea value={artifactSpec} onChange={event => setArtifactSpec(event.target.value)} /></label>
      <button type="button" disabled={blocked || !artifactSpec.trim()} onClick={() => createArtifact(false)}>Render specification</button>
      <label>Artifact brief <textarea value={artifactBrief} onChange={event => setArtifactBrief(event.target.value)} /></label>
      <button type="button" disabled={blocked || !artifactBrief.trim()} onClick={() => createArtifact(true)}>Generate blueprint</button>
      {slide && <section aria-label="Slide preview">
        <h3>{slide.title}</h3>
        <ul>{(Array.isArray(slide.bullets) ? slide.bullets : []).filter(item => typeof item === "string").slice(0, 5).map((item, i) => <li key={i}>{item}</li>)}</ul>
        <button type="button" disabled={slideIndex === 0} onClick={() => setSlideIndex(slideIndex - 1)}>Previous slide</button>
        <button type="button" disabled={slideIndex + 1 >= (slides?.length ?? 0)} onClick={() => setSlideIndex(slideIndex + 1)}>Next slide</button>
      </section>}
      {artifact && <><pre>{artifact.content_text}</pre><a download={`artifact.${artifact.mime_type === "application/json" ? "json" : "md"}`} href={`data:${artifact.mime_type};charset=utf-8,${encodeURIComponent(artifact.content_text)}`}>Download artifact</a></>}
    </details>
    <details>
      <summary>Local verification</summary>
      <label>Bridge session token <input type="password" autoComplete="off" value={bridgeToken} onChange={event => setBridgeToken(event.target.value)} /></label>
      <div className="forge-command-actions">{["typecheck", "lint", "test", "build", "status", "diff"].map(script => <button key={script} type="button" disabled={busy || !bridgeToken} onClick={() => void act(async () => {
        const response = await fetch(`http://127.0.0.1:8790/${script === "status" || script === "diff" ? "git" : "verify"}/${script}`, { method: "POST", headers: { Authorization: `Bearer ${bridgeToken}` } });
        if (!response.ok) throw Error(`Bridge returned HTTP ${response.status}.`);
        const result = await response.json();
        setBridgeOutput([`Exit ${result.exitCode ?? "interrupted"} · ${result.durationMs} ms`, result.stdout, result.stderr].filter(Boolean).join("\n"));
      })}>{script}</button>)}</div>
      {bridgeOutput && <pre>{bridgeOutput}</pre>}
    </details>
    {error && <p role="alert">{error}</p>}
  </details>;
}
