import { useComposerVoice } from "../components/ui/useComposerVoice";
import { ForgeActivity, ForgeTerminal } from "../components/studio/ForgeActivity";
import { KortexaMark } from "../components/brand/KortexaMark";
import { ForgeDiff } from "../components/studio/ForgeDiff";
import { ComposerAttach } from "../components/ui/ComposerAttach";
import { AnswerCard, Composer, GlassPanel, GhostButton, Pill, PrimaryButton, QuotaMeter, SegmentedControl } from "../components/ui/Glass";
import { transitionGlass } from "../components/ui/glassMotion";
import type { CSSProperties } from "react";
import { AgentWorkbench } from "../components/studio/AgentWorkbench";
import { HeaderSlider } from "../components/layout/TopBar";
import { folderPicker, readProjectFolder, saveMountedFile, type FolderHandle } from "../components/studio/localFolder";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { EdgeHealth, type EdgeHealthState } from "../components/ui/EdgeHealth";
import { AtTokens, useAtCommands } from "../components/ui/AtCommandMenu";
import { useForge, type VerificationScript } from "../components/studio/useForge";
import "../styles/studio.css";

const ForgeSandbox = lazy(() => import("../components/studio/ForgeSandbox").then(module => ({ default: module.ForgeSandbox })));

const designs = [
  { value: "A", label: "Forge Cockpit" },
  { value: "B", label: "Glass Workbench" },
  { value: "C", label: "Split Terminal" },
] as const;

export type StudioDesign = typeof designs[number]["value"];
export function StudioDesignSwitcher({ design, onChange }: { design: StudioDesign; onChange: (design: StudioDesign) => void }) {
  return <HeaderSlider options={designs} label="Forge layout" value={design} onChange={onChange} />;
}

const views = ["Source", "Patch Diff", "Live Sandbox"] as const;
type View = typeof views[number];
const pipeline = ["Pre-Pass", "Explorer + Spec Subagents", "SEARCH/REPLACE Diff", "Verify Gate"];
const telemetry = ["⚡ Slicing AST · 0t", "Symbol Graph · planning", "🛠 Patching Diff", "Sandbox Verify"];

function Pipeline({ stage, running, compact = false }: { stage: number; running: boolean; compact?: boolean }) {
  return <section className={`forge-pipeline${compact ? " forge-telemetry" : ""}`} aria-label="Agent pipeline" data-running={running || undefined} style={{ "--pipeline-fill": Math.max(0, stage) / pipeline.length } as CSSProperties}>
    {!compact && <h2>Agent Pipeline</h2>}
    <span className="forge-conduit" aria-hidden="true" /><ol>{pipeline.map((name, index) => <li key={name} data-state={index === stage && running ? "active" : stage > index ? "complete" : "pending"}>
      <span className="forge-step-dot" aria-hidden="true">{stage > index ? <span className="glass-step-check">✓</span> : index + 1}</span>
      <span>{name}</span>
      {!compact && running && index === stage && <small>Active</small>}
    </li>)}</ol>
  </section>;
}

export default function Studio({ design, seed, artifact, onTelemetry, onFilesChange, onCreate, onEngineChange, accountId, byokHeaders, bank, remaining, tokenLimit, savedTotal, onUsageChange, health, context, onLocalAction, onCouncil, workbenchAction }: {
  workbenchAction?: { target: string; nonce: number };
  design: StudioDesign;
  seed?: string;
  artifact?: string;
  onTelemetry: (value?: string) => void;
  onFilesChange: (paths: string[]) => void;
  onCreate: (prompt: string) => boolean;
  onEngineChange: (enabled: boolean) => void;
  accountId: string;
  byokHeaders?: Record<string, string>;
  bank: number;
  remaining: number;
  tokenLimit: number;
  savedTotal: number;
  onUsageChange: () => Promise<void>;
  health: EdgeHealthState;
  onLocalAction: (prompt: string) => boolean;
  onCouncil: (prompt: string) => void;
  context: { label: string; content: string }[];
}) {
  const importedArtifact = useRef<string>();
  const drawerId = useId();
  const fileToggleRef = useRef<HTMLButtonElement>(null);
  const toolsRef = useRef<HTMLDetailsElement>(null);
  const [file, setFile] = useState("src/components/StatusCard.tsx");
  const [drawerTab, setDrawerTab] = useState<"Memory" | "Permissions" | "Connectors">();
  const [pickElement, setPickElement] = useState(false);
  const [element, setElement] = useState<{ tag: string; text: string }>();
  const [replacement, setReplacement] = useState("");
  const [editError, setEditError] = useState("");
  const [rewind, setRewind] = useState(0);
  const [disabledConnectors, setDisabledConnectors] = useState<Record<string, boolean>>({});
  const [doctor, setDoctor] = useState<string[]>([]);
  const [previewRevision, setPreviewRevision] = useState(0);
  const [view, setView] = useState<View>("Source");
  const [drawerOverrides, setDrawerOverrides] = useState<Partial<Record<StudioDesign, boolean>>>({});
  const [command, setCommand] = useState(seed ?? "");
  const [workPanelOpen, setWorkPanelOpen] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const mounts = useRef(new Map<number, { directory: FolderHandle; originals: Record<string, string> }>());
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderStatus, setFolderStatus] = useState("");
  const voice = useComposerVoice(text => setCommand(value => [value.trim(), text].filter(Boolean).join(" ")), setFolderStatus);
  const voiceToggle = useRef(voice.toggle);
  voiceToggle.current = voice.toggle;
  useEffect(() => {
    const openVoice = () => void voiceToggle.current();
    window.addEventListener("open-voice-input", openVoice);
    return () => window.removeEventListener("open-voice-input", openVoice);
  }, []);
  const [exportError, setExportError] = useState("");
  const offline = health.state === "offline";
  const forge = useForge(accountId, byokHeaders, onUsageChange, offline);
  const { project, stage, running } = forge;
  const commands = useAtCommands(command, setCommand, Object.keys(project.files));
  const [bridgeToken, setBridgeToken] = useState("");
  const [bridgeScript, setBridgeScript] = useState<VerificationScript>();
  const checkpoints = project.checkpoints ?? [];
  const baseline = checkpoints.slice(0, project.cursor ?? checkpoints.length).reverse().find(point => point.label.startsWith("Before ") && !point.label.startsWith("Before Reject hunk"));
  const changedPaths = baseline ? Object.keys({ ...baseline.files, ...project.files })
    .filter(path => baseline.files[path] !== project.files[path]) : [];
  const diffPath = changedPaths.includes(file) ? file : changedPaths[0];
  const mentionedPaths = Object.keys(project.files).filter(path => command.split(/\s+/).includes(`@${encodeURIComponent(path)}`));
  const contextPaths = mentionedPaths.length ? [...new Set(["KORTEXA.md", ...mentionedPaths])].filter(path => Object.hasOwn(project.files, path)) : Object.keys(project.files);
  const estimate = Math.ceil((command.length + contextPaths.reduce((size, path) => size + project.files[path].length, 0)) / 4);

  const drawerOpen = drawerOverrides[design] ?? design !== "C";
  const openFile = Object.hasOwn(project.files, file) ? file : Object.keys(project.files)[0];
  const finished = project.tasks.filter(task => task.done).length;
  const queued = finished < project.tasks.length;
  const byok = Boolean(byokHeaders);

  let connectorNames: string[] = [];
  if (drawerTab === "Connectors") {
    try {
      const config = JSON.parse(project.files[".mcp.json"] ?? "{}");
      connectorNames = Object.keys(config.mcpServers ?? {});
    } catch { /* Invalid connector configuration is handled in the source editor. */ }
  }

  function applyElementEdit() {
    if (!element) return;
    const safeText = replacement.replace(/[&<>{}]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "{": "&#123;", "}": "&#125;" })[char] ?? char);
    const escaped = element.text.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
    const needle = new RegExp(`<${element.tag}(?:\\s+[^<>]*)?>\\s*${escaped}\\s*</${element.tag}>`, "g");
    const matches = Object.entries(project.files).filter(([path]) => /\.(?:html|svg|[jt]sx)$/i.test(path)).flatMap(([path, source]) =>
      [...source.matchAll(needle)].map(match => ({ path, source, block: match[0], after: match[0].slice(0, match[0].indexOf(">") + 1) + safeText + match[0].slice(match[0].lastIndexOf("</")) })));
    if (matches.length !== 1) { setEditError("Select text with one matching static source element."); return; }
    const match = matches[0];
    const rule = project.permissions?.[match.path];
    if (rule === "Hard Deny" || rule === "Ask" && !window.confirm(`Allow Forge to edit ${match.path}?`)) return;
    forge.applyLayoutFix(match.path, match.source, match.block, match.after);
    setElement(undefined);
    setEditError("");
  }

  useEffect(() => { onFilesChange(Object.keys(project.files)); }, [onFilesChange, project.files]);
  useEffect(() => { onTelemetry(running ? telemetry[stage] : undefined); return () => onTelemetry(undefined); }, [stage, running, onTelemetry]);
  useEffect(() => {
    if (!workbenchAction?.target.startsWith("file:") || running) return;
    const path = workbenchAction.target.slice(5);
    const index = forge.projects.findIndex(entry => Object.hasOwn(entry.files, path));
    if (index < 0) return;
    if (!Object.hasOwn(project.files, path)) forge.select(index);
    setFile(path);
    setView("Source");
  }, [workbenchAction]);
  useEffect(() => { if (seed) setCommand(seed); }, [seed]);
  useEffect(() => { if (forge.permissions.length) setWorkPanelOpen(true); }, [forge.permissions.length]);

  useEffect(() => {
    if (!artifact || importedArtifact.current === artifact) return;
    importedArtifact.current = artifact;
    const code = artifact.match(/```(tsx|jsx|ts|js|html|css|sql|py)\s*\n([\s\S]+?)```/i);
    const path = code ? `chat-artifact.${code[1].toLowerCase()}` : "chat-artifact.md";
    forge.edit(path, (code?.[2] ?? artifact).slice(0, 40_000));
    setFile(path);
    setView("Source");
  }, [artifact]);

  useEffect(() => {
    const browse = () => commands.browse();
    const slice = (event: Event) => {
      const detail = (event as CustomEvent<{ kind: string; text?: string }>).detail;
      if (detail.kind === "code") void forge.command("@ast-slice");
      else if (detail.text) forge.importContext(detail.text);
    };
    const image = (event: Event) => {
      const file = (event as CustomEvent<File>).detail;
      if (!file?.type.startsWith("image/") || file.size > 5_000_000) return;
      void forge.fromImage(file);
    };
    window.addEventListener("korti:browse", browse);
    window.addEventListener("korti:drop-text", slice);
    window.addEventListener("korti:image", image);
    return () => { window.removeEventListener("korti:browse", browse); window.removeEventListener("korti:drop-text", slice); window.removeEventListener("korti:image", image); };
  });

  function toggleDrawer(open: boolean) {
    setDrawerOverrides(overrides => ({ ...overrides, [design]: open }));
  }

  function selectFile(path: string) {
    setFile(path);
    if (Object.hasOwn(project.files, path)) forge.report(`Open ${path}`, project.files[path].slice(0, 32000));
    setView("Source");
    if (design === "C") {
      toggleDrawer(false);
      fileToggleRef.current?.focus();
    }
  }

  function prepareVerification(script: VerificationScript) {
    setWorkPanelOpen(true);
    if (!bridgeToken.trim()) setBridgeScript(script);
    else void forge.runVerification(script, bridgeToken.trim());
  }

  function runCommand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!command.trim() || running) return;
    if (onCreate(command)) { setCommand(""); return; }
    const slash = /^\/(undo|test|commit|explain|diff)(?:\s|$)/i.exec(command.trim())?.[1]?.toLowerCase();
    if (slash) {
      setCommand("");
      switch (slash) {
        case "undo": {
          const current = project.cursor ?? checkpoints.length - 1;
          if (current > 0) forge.restore(current - 1);
          else forge.report("Undo", "No earlier checkpoint is available.");
          return;
        }
        case "test":
          prepareVerification("test");
          return;
        case "commit": void exportZip(true); return;
        case "explain":
          if (openFile) void forge.command(`Explain the role, structure, and assumptions of @${encodeURIComponent(openFile)} in this project.`);
          return;
        case "diff": setView("Patch Diff"); return;
      }
    }
    if (/^@recall(?:\s|$)/i.test(command.trim())) { setCommand(""); forge.recall(command.replace(/^@recall/i, "").trim()); return; }
    if (/^@council(?:\s|$)/i.test(command.trim())) { onCouncil(command.trim()); setCommand(""); return; }
    if (onLocalAction(command)) { setCommand(""); return; }
    const source = /(?:^|\s)@from-(resume|notes)(?:\s|$)/.exec(command)?.[1];
    if (source) {
      const item = context.find(entry => entry.label.toLowerCase().includes(source));
      if (item) { forge.importContext(item.content); setCommand(""); selectFile("Kortexa-context.md"); }
      else setShowContext(true);
      return;
    }
    if (/(?:^|\s)@auto-repair(?:\s|$)/i.test(command)) {
      setView("Live Sandbox");
      forge.retryPreview();
    } else void forge.command(command.trim());
    setCommand("");
  }

  async function exportZip(review = false) {
    setExportError("");
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      if (review) {
        for (const path of changedPaths) {
          if (baseline && Object.hasOwn(baseline.files, path)) zip.file(`before/${path}`, baseline.files[path]);
          if (Object.hasOwn(project.files, path)) zip.file(`after/${path}`, project.files[path]);
        }
        if (project.patch) zip.file("changes.search-replace.txt", project.patch);
        zip.file("REVIEW.md", `# ${project.name}\n\nSuggested commit message: ${checkpoints[project.cursor ?? checkpoints.length - 1]?.label ?? "Update project"}\n\nChanged files\n${changedPaths.map(path => `- ${path}`).join("\n") || "No recorded checkpoint changes."}\n\nTask plan\n${project.tasks.map(task => `- [${task.done ? "x" : " "}] ${task.taskSummary}`).join("\n")}`);
      } else Object.entries(project.files).forEach(([path, content]) => zip.file(path, content));
      const url = URL.createObjectURL(await zip.generateAsync({ type: "blob" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}${review ? "-review" : ""}.zip`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError("Could not export this workspace.");
    }
  }

  const layoutFix = doctor.some(issue => issue.startsWith("Horizontal overflow"))
    ? Object.entries(project.files).flatMap(([path, source]) => {
      if (!path.endsWith(".css")) return [];
      const declarations = [...source.matchAll(/(?:^|[;{])\s*width:\s*([1-9]\d{3,})px\s*;/gm)];
      if (declarations.length !== 1) return [];
      const before = declarations[0][0];
      if (source.indexOf(before) !== source.lastIndexOf(before)) return [];
      const after = before.replace(/width:\s*([1-9]\d{3,})px/, "width: min(100%, $1px)");
      return [{ path, before, after, source }];
    })[0] : undefined;

  const mount = mounts.current.get(forge.selected);
  async function mountFolder() {
    const pick = folderPicker();
    if (!pick) { setFolderStatus("Folder access is unavailable here. Use the virtual project and Bundle .ZIP."); return; }
    setFolderBusy(true);
    try {
      const directory = await pick.call(window, { mode: "readwrite" });
      const { files, skipped } = await readProjectFolder(directory);
      const paths = Object.keys(files);
      if (!paths.length) { setFolderStatus("No supported text files were found in this folder."); return; }
      mounts.current.set(forge.projects.length, { directory, originals: { ...files } });
      forge.mountProject(directory.name, files);
      setFile(paths[0]);
      setView("Source");
      setFolderStatus(`Mounted ${directory.name} · ${paths.length} files${skipped ? ` · ${skipped} entries skipped` : ""}. Forge requests may send selected project context to the Edge API.`);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setFolderStatus(error instanceof Error ? error.message : "Could not open the folder.");
    } finally { setFolderBusy(false); }
  }

  async function saveFile() {
    if (!mount || !Object.hasOwn(mount.originals, openFile)) return;
    const source = project.files[openFile];
    setFolderBusy(true);
    try {
      await saveMountedFile(mount.directory, openFile, mount.originals[openFile], source);
      mount.originals[openFile] = source;
      setFolderStatus(`Saved ${mount.directory.name}/${openFile}.`);
    } catch (error) {
      setFolderStatus(error instanceof Error ? error.message : "Could not save the file.");
    } finally { setFolderBusy(false); }
  }

  const composer = <div className="at-anchor">
    {commands.menu}
    <AtTokens tokens={commands.tokens} />
    <Composer as="form" className="forge-composer" data-listening={voice.listening || undefined} onSubmit={runCommand}>
      <ComposerAttach disabled={running} onVoice={voice.toggle} accept="image/*,.txt,.md,.json,.js,.jsx,.ts,.tsx,.css,.html,.py,.sql"
        onMention={() => { commands.control.current?.focus(); commands.update(`${command.trimEnd()} @`.trimStart(), command.trimEnd().length + (command.trim() ? 2 : 1)); }}
        onSnippet={() => { setCommand(value => value + "\n```\n\n```"); commands.control.current?.focus(); }}
        onUpload={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          if (file.size > 5_000_000) { setFolderStatus("Choose an attachment under 5 MB."); return; }
          if (file.type.startsWith("image/")) { forge.fromImage(file); return; }
          if (file.size > 150_000) { setFolderStatus("Choose a text file under 150 KB."); return; }
          void file.text().then(text => { forge.importContext(text); selectFile("Kortexa-context.md"); setFolderStatus(`Attached ${file.name}`); })
            .catch(() => setFolderStatus("Could not read the attachment."));
        }} />
      <textarea rows={1} ref={element => { commands.control.current = element; }} aria-label="Forge command" data-cursor="input" value={command} {...commands.inputProps}
        onChange={event => commands.update(event.target.value, event.target.selectionStart ?? 0)}
        onSelect={event => commands.caret(event.currentTarget.selectionStart ?? 0)}
        onBlur={commands.close} onKeyDown={event => {
          if (commands.onKeyDown(event) || event.nativeEvent.isComposing || event.key !== "Enter" || event.shiftKey) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }} placeholder="Describe what to build or change…" />
      {voice.listening && <GhostButton onClick={voice.toggle} aria-label="Stop voice input">■</GhostButton>}
      <button type="button" aria-label="Browse @ skills" onClick={commands.browse}>@</button>
      {running ? <GhostButton onClick={forge.stop}>Stop</GhostButton> : <PrimaryButton ripple className="glass-send" type="submit" aria-label="Run Forge command" disabled={!command.trim()}>↑</PrimaryButton>}
    </Composer>
  </div>;

  const fileDrawer = <GlassPanel as="aside" id={drawerId} className="forge-files" aria-label="Project files">
    <h2>File Tree</h2>
    <div className="forge-tree">{!openFile && <p className="empty-state">Mount a local folder or start a project to add files.</p>}{Object.keys(project.files).sort().map(path =>
      <button type="button" key={path} data-cursor="interactive" data-slicing={stage === 0 && /\.[jt]sx?$|\.py$/.test(path) || undefined} aria-current={openFile === path ? "true" : undefined} onClick={() => selectFile(path)}>
        <span aria-hidden="true">◇</span>{path}
      </button>)}</div>
    <h2>Component Vault</h2>
    {["JWT auth", "Supabase login", "Navbar", "CRUD table", "Theme toggle", "API client"].map(block =>
      <Pill key={block} className="forge-vault-card" onClick={() => setCommand(`@vault ${block}`)}>{block}</Pill>)}
  </GlassPanel>;

  const fileToggle = <button ref={fileToggleRef} type="button" className="forge-file-toggle" aria-label={drawerOpen ? "Hide project files" : "Show project files"}
    aria-expanded={drawerOpen} aria-controls={drawerOpen ? drawerId : undefined} onClick={() => toggleDrawer(!drawerOpen)}>
    <span aria-hidden="true">▤</span>{(drawerOpen || design === "C") && "Files"}
  </button>;

  const tasks = <section className="forge-tasks">
    <div className="forge-section-heading"><h2>Task Checklist</h2>{project.tasks.length > 0 && <span>{finished} / {project.tasks.length}</span>}</div>
    {project.tasks.length ? <ul>{project.tasks.map(task => {
      const blocked = project.tasks.some(other => !other.done && task.imports.includes(other.filePath));
      return <li key={task.id} data-done={Boolean(task.done)}>
        <span aria-hidden="true">{task.done ? "✓" : "○"}</span>
        <button type="button" title={task.filePath} disabled={running || blocked || offline && !task.done}
          onClick={() => task.done ? selectFile(task.filePath) : void forge.build(false, task.filePath)}>{task.taskSummary || task.filePath}</button>
      </li>;
    })}</ul> : <p className="empty-state">{running ? "Forge is preparing the plan…" : "Describe a change to build a file-by-file plan."}</p>}
  </section>;

  const runTool = (action: () => void) => () => { if (toolsRef.current) toolsRef.current.open = false; action(); };
  const buildHint = offline ? "Edge API is offline" : !project.tasks.length ? "Describe a change first: Forge plans the files, then you build them" : !queued ? "Every planned file is built" : "";

  return <section className={`forge forge-v2 forge-design-${design.toLowerCase()}`} aria-label="Kortexa Studio" data-cursor="canvas">
    <header className="forge-header">
      <div className="forge-identity">
        <KortexaMark size={28} className="forge-logo" /><h1>Studio</h1>
        <select aria-label="Project" value={forge.selected} disabled={running || folderBusy} onChange={event => forge.select(Number(event.target.value))}>
          {forge.projects.map((item, index) => <option key={index} value={index}>{item.name}</option>)}
        </select>
      </div>
      <div className="forge-bar-actions">
        <SegmentedControl label="Forge engine" value={byok} onChange={onEngineChange}
          options={[{ value: false, label: `Eco · ${(bank / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k banked` }, { value: true, label: "Own key" }]} />
        <span className="forge-quota" title={`Used this session: ${forge.usedTokens.toLocaleString()} tokens`}>
          <QuotaMeter value={remaining} max={tokenLimit} /><b>{remaining.toLocaleString()}t</b> left
        </span>
        {Math.max(savedTotal, project.saved) > 0 && <span className="forge-savings" role="status">Saved {Math.max(savedTotal, project.saved).toLocaleString()}t</span>}
        <details ref={toolsRef} className="forge-menu">
          <summary>Tools</summary>
          <div className="forge-menu-panel" role="group" aria-label="Studio tools">
            <h3>Project</h3>
            <button type="button" onClick={runTool(() => setShowContext(open => !open))}>Import from my Kortexa</button>
            <button type="button" disabled={running || folderBusy} onClick={runTool(() => void mountFolder())}>Open a local folder</button>
            <button type="button" disabled={running} onClick={runTool(forge.fork)}>Fork this session</button>
            <h3>Export</h3>
            <button type="button" onClick={runTool(() => void exportZip())}>Download as .zip</button>
            <button type="button" onClick={runTool(() => void exportZip(true))}>Export for review</button>
            <h3>Context</h3>
            <button type="button" disabled={running || offline} onClick={runTool(() => void forge.command("/compact"))}>Compact context</button>
            {(["Memory", "Permissions", "Connectors"] as const).map(tab => <button key={tab} type="button" aria-pressed={drawerTab === tab}
              onClick={runTool(() => setDrawerTab(current => current === tab ? undefined : tab))}>{tab === "Memory" ? "Project memory (KORTEXA.md)" : tab === "Permissions" ? "File permissions" : "Connectors"}</button>)}
            <p className="forge-menu-note">Next request ≈ {estimate.toLocaleString()} tokens of context · {contextPaths.length} files</p>
          </div>
        </details>
      </div>
    </header>
    {health.state !== "online" && <EdgeHealth health={health} telemetry={running ? telemetry[stage] : undefined} />}
    {folderStatus && <p className="forge-mount-status" role="status">{folderStatus}<button type="button" aria-label="Dismiss" onClick={() => setFolderStatus("")}>×</button></p>}
    {drawerTab && <section className="forge-glass forge-sheet" aria-label={drawerTab}>
      <div className="forge-sheet-head"><strong>{drawerTab === "Memory" ? "Project memory" : drawerTab === "Permissions" ? "File permissions" : "Connectors"}</strong>
        <button type="button" aria-label="Close" onClick={() => setDrawerTab(undefined)}>×</button></div>
      {drawerTab === "Memory" && <label>KORTEXA.md · rules Forge follows in this project<textarea key={project.name} defaultValue={project.files["KORTEXA.md"] ?? ""} maxLength={40000} onBlur={event => {
        if (event.currentTarget.value !== project.files["KORTEXA.md"]) forge.saveRules(event.currentTarget.value);
      }} disabled={running} /></label>}
      {drawerTab === "Permissions" && <label>What Forge may do to {openFile || "this file"}<select value={project.permissions?.[openFile] ?? "Allow"} onChange={event => forge.setPermission(openFile, event.target.value)} disabled={running || !openFile}>
        <option>Allow</option><option>Ask</option><option>Hard Deny</option>
      </select></label>}
      {drawerTab === "Connectors" && <>
        {!connectorNames.length && <p>No connectors yet. Add an <code>.mcp.json</code> file to the project, or connect one from Customize → Connectors.</p>}
        {connectorNames.map(name => <label key={name} className="forge-check"><input type="checkbox" checked={!disabledConnectors[name]} onChange={event => setDisabledConnectors({ ...disabledConnectors, [name]: !event.target.checked })} /> {name}</label>)}
      </>}
    </section>}
    {forge.routing?.verify_attempts && <details className="forge-glass"><summary>Verify Gate · Attempt {forge.routing.verify_attempts}/3</summary>
      {forge.routing.repair_diagnostics?.map((errors, index) => <pre key={index}>{errors.join("\n")}</pre>)}
    </details>}
    {showContext && <div className="forge-command-actions forge-context-import">
      {context.length ? context.map(item => <button key={item.label} type="button" onClick={() => {
        forge.importContext(item.content); selectFile("Kortexa-context.md"); setShowContext(false);
      }}>{item.label}</button>) : <p>Save a resume, lab note or study card in Chat to import it here.</p>}
      <button type="button" aria-label="Close" onClick={() => setShowContext(false)}>×</button>
    </div>}
    {Boolean(project.checkpoints?.length) && <div className="forge-time-machine">
      <label>Forge Time-Machine <input type="range" aria-label="Forge checkpoint" min={0} max={(project.checkpoints?.length ?? 1) - 1}
        value={project.cursor ?? 0} disabled={running} onChange={event => forge.restore(Number(event.target.value))} /></label>
      <span>{project.checkpoints?.[project.cursor ?? 0]?.label}</span>
      <select aria-label="Checkpoint to rewind" value={Math.min(rewind, (project.checkpoints?.length ?? 1) - 1)} onChange={event => setRewind(Number(event.target.value))}>
        {project.checkpoints?.map((checkpoint, index) => <option key={index} value={index}>{checkpoint.label}</option>)}
      </select>
      <button type="button" disabled={running} onClick={() => forge.restore(Math.min(rewind, (project.checkpoints?.length ?? 1) - 1))}>Rewind</button>
      <button type="button" disabled={running} onClick={forge.fork}>Fork checkpoint</button>
    </div>}
    <div className="forge-workspace" data-files-open={drawerOpen} onKeyDown={event => {
      if (event.key === "Escape" && workPanelOpen && !event.defaultPrevented) { setWorkPanelOpen(false); return; }
      if (event.key === "Escape" && design === "C" && drawerOpen) { toggleDrawer(false); fileToggleRef.current?.focus(); }
    }}>
      <div className="forge-file-slot">{fileToggle}{drawerOpen && fileDrawer}</div>
      <GlassPanel className="forge-viewport forge-glass" aria-label="Project viewport">
        <div className="forge-view-toolbar">
          <SegmentedControl options={views.map(value => ({ value, label: value }))} label="Viewport mode" value={view} onChange={next => transitionGlass(() => setView(next))} />
          {mount && <button type="button" disabled={running || folderBusy || !Object.hasOwn(mount.originals, openFile) || mount.originals[openFile] === project.files[openFile]} onClick={() => void saveFile()}>Save Mounted File</button>}
          <GhostButton className="forge-work-toggle" aria-expanded={workPanelOpen} onClick={() => setWorkPanelOpen(value => !value)}>Agent workspace</GhostButton>
        </div>
        <div className="forge-breadcrumb">{view === "Source" ? openFile : view === "Patch Diff" ? "Last applied patch" : project.name}</div>
        <div key={view} className="forge-view-content glass-transition">
          {view === "Source" && !openFile && <p className="empty-state">Select a project file to view its source.</p>}
          {view === "Source" && openFile && <textarea key={openFile} className="forge-source forge-editor" aria-label={`Edit ${openFile}`} data-cursor="code"
            value={project.files[openFile] || ""} onChange={event => forge.edit(openFile, event.target.value)}
            spellCheck={false} autoCapitalize="off" disabled={running} />}
          {view === "Patch Diff" && <AnswerCard key={project.patch} className="forge-diff" data-cursor="code">
            {diffPath && baseline ? <>
              <label>Changed file <select value={diffPath} onChange={event => setFile(event.target.value)}>
                {changedPaths.map(path => <option key={path}>{path}</option>)}
              </select></label>
              <ForgeDiff key={`${diffPath}:${project.files[diffPath]}`} path={diffPath}
                before={baseline.files[diffPath] ?? ""} after={project.files[diffPath] ?? ""}
                accepted={project.review ?? []} onAccept={forge.acceptHunk}
                disabled={running || ["Ask", "Hard Deny"].includes(project.permissions?.[diffPath] ?? "")}
                onReject={next => forge.revertHunk(diffPath, project.files[diffPath] ?? "", next)} />
            </> : project.patch ? <pre>{project.patch}</pre> : <p>File changes from a Forge run will appear here for review.</p>}
          </AnswerCard>}
          {view === "Live Sandbox" && <>
            {doctor.length > 0 && <div className="forge-fault" role="status"><strong>Visual DOM Doctor</strong>
              {doctor.map(issue => <p key={issue}>{issue}</p>)}
              {layoutFix && <div className="forge-diff"><pre>{`<<<<<<< SEARCH\n${layoutFix.before}\n=======\n${layoutFix.after}\n>>>>>>> REPLACE`}</pre>
                <button type="button" disabled={running} onClick={() => forge.applyLayoutFix(layoutFix.path, layoutFix.source, layoutFix.before, layoutFix.after)}>Apply local CSS patch</button></div>}
              <button type="button" disabled={offline || running} onClick={() => void forge.command(`Propose surgical SEARCH / REPLACE fixes for this rendered layout: ${doctor.join("; ")}`)}>Plan surgical fix</button>
            </div>}
            <div className="forge-preview-actions"><button type="button" onClick={() => setPreviewRevision(value => value + 1)}>Reload preview</button>
              <button type="button" aria-pressed={pickElement} onClick={() => { setPickElement(!pickElement); setElement(undefined); }}>Select Element to Edit</button>
            </div>
            {element && <div className="forge-preview-actions"><label>Element text <input value={replacement} onChange={event => setReplacement(event.target.value)} /></label><button type="button" disabled={running} onClick={applyElementEdit}>Apply text patch</button>{editError && <span role="alert">{editError}</span>}</div>}
            {forge.previewFault && <div className="forge-fault" role="status" data-cursor="code">
              <strong>{forge.previewFault.path}:{forge.previewFault.line}</strong><p>{forge.previewFault.trace}</p>
              <pre>{(project.files[forge.previewFault.path] ?? "").split("\n").slice(Math.max(0, forge.previewFault.line - 5), Math.max(0, forge.previewFault.line - 5) + 10).join("\n")}</pre>
            </div>}
            {forge.recovered && <p className="forge-recovered" role="status">✓ Preview verified after repair</p>}
            <Suspense fallback={<p className="glass-loading" role="status">Loading preview…</p>}><ForgeSandbox key={previewRevision} files={project.files} onFault={forge.repair} onReady={forge.previewReady} onInspect={setDoctor} onSelect={pickElement ? (tag, text) => { setElement({ tag, text }); setReplacement(text); setEditError(""); } : undefined} /></Suspense>
          </>}
        </div>
        <ForgeTerminal onRun={prepareVerification} disabled={running} entries={[...forge.activity, ...forge.toolCalls.filter(item => item.title.startsWith("Run "))
          .map(item => [item.title, item.output].filter(Boolean).join("\n"))]} />
        <footer className="forge-statusbar"><span><i aria-hidden="true" /> {project.name}</span>
          <span>{forge.routing?.alias ?? "kortexa-coder"} · {forge.routing?.provider ?? "ready"}{forge.routing?.latency_ms !== undefined ? ` · ${forge.routing.latency_ms} ms` : ""}</span></footer>
      </GlassPanel>
      <GlassPanel as="aside" className="forge-dock forge-glass" data-open={workPanelOpen} aria-label="Agent workspace">
        <GhostButton className="forge-work-toggle" onClick={() => setWorkPanelOpen(false)}>Close agent workspace</GhostButton>
        <Pipeline stage={stage} running={running} />
        <div className="forge-command-actions forge-build-actions" title={buildHint || undefined}>
          <button type="button" className="is-primary" disabled={!queued || running || offline} onClick={() => void forge.build(false)}>Build next file</button>
          <button type="button" disabled={!queued || running || !byok || offline} title={!byok ? "Switch to Own key to build every file in one go" : undefined} onClick={() => void forge.build(true)}>Build all</button>
          <button type="button" disabled={running || offline} title="Map the symbols in the open file so Forge sends only what it needs" onClick={() => void forge.command("@ast-slice")}>Slice code</button>
        </div>
        {buildHint && !running && <p className="forge-hint">{buildHint}.</p>}
        {(forge.error || exportError) && <p className="forge-error" role="alert">{forge.error || exportError}</p>}
        {tasks}
        {forge.permissions.map(item => <section className="forge-permission" key={item.id} aria-label="Permission required">
          <strong>{item.title}</strong>
          <div><PrimaryButton onClick={() => forge.decide(item.id, true)}>Allow</PrimaryButton>
            <GhostButton onClick={() => forge.decide(item.id, false)}>Deny</GhostButton></div>
        </section>)}
        {bridgeScript && <form className="forge-permission" onSubmit={event => {
          event.preventDefault();
          if (!bridgeToken.trim()) return;
          setBridgeScript(undefined);
          void forge.runVerification(bridgeScript, bridgeToken.trim());
        }}><label>Local bridge session token<input type="password" autoComplete="off" value={bridgeToken} onChange={event => setBridgeToken(event.target.value)} /></label>
          <GhostButton type="submit">Connect and prepare {bridgeScript === "test" ? "tests" : bridgeScript}</GhostButton></form>}
        <ForgeActivity items={forge.toolCalls} />
        <AgentWorkbench key={`${accountId}:${forge.selected}:${project.name}`} accountId={accountId} projectIndex={forge.selected} name={project.name}
          files={project.files} headers={byokHeaders} action={workbenchAction} disabled={running || offline} onApply={forge.applyAgentFiles} onTrace={forge.recordTrace} />
        {composer}
      </GlassPanel>
    </div>
  </section>;
}
