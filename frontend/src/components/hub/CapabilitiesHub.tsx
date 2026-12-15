/**
 * "Customize Kortexa" — connectors (MCP), skills, plugins, projects and memory,
 * backed by the edge platform registry (/api/mcp, /api/skills, /api/plugins,
 * /api/workspaces, /api/memory). Plan limits come back as 402 and open the
 * upgrade dialog automatically (see apiFetch).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../../auth/supabase";
import { CraftIcon } from "../ui/craft";
import { ProBadge } from "../../billing/Pricing";
import type { PlanId } from "../../billing/plans";
import "./hub.css";

type Tab = "connectors" | "skills" | "plugins" | "projects" | "memory";
const tabs: { id: Tab; label: string; icon: string; blurb: string }[] = [
  { id: "connectors", label: "Connectors", icon: "plug", blurb: "Give Kortexa safe access to your apps and data through MCP servers." },
  { id: "skills", label: "Skills", icon: "sparkle", blurb: "Reusable instructions Kortexa loads when a task needs them. Upload a SKILL.md." },
  { id: "plugins", label: "Plugins", icon: "puzzle", blurb: "Bundles of skills, commands and hooks installed from a plugin.json manifest." },
  { id: "projects", label: "Projects", icon: "folder", blurb: "Workspaces with their own rules, memory and sessions." },
  { id: "memory", label: "Memory", icon: "brain", blurb: "What Kortexa remembers about you across chats. Edit or forget anything." },
];

const builtIns = [
  { name: "Web search", detail: "Live results with sources", status: "Built in" },
  { name: "Gmail drafts", detail: "Draft emails, you press send", status: "Built in" },
  { name: "WhatsApp drafts", detail: "Prefilled messages via wa.me links", status: "Built in" },
  { name: "Calendar (.ics)", detail: "Export plans to any calendar", status: "Built in" },
  { name: "PDF & images", detail: "Read, merge, split and OCR files", status: "Built in" },
  { name: "App bridge", detail: "Act in local apps with approval", status: "Max" },
];
const catalog = [
  { name: "GitHub", endpoint: "https://api.githubcopilot.com/mcp/" },
  { name: "Notion", endpoint: "https://mcp.notion.com/mcp" },
  { name: "Linear", endpoint: "https://mcp.linear.app/mcp" },
  { name: "Atlassian", endpoint: "https://mcp.atlassian.com/v1/sse" },
  { name: "Figma", endpoint: "https://mcp.figma.com/mcp" },
];

type Row = Record<string, unknown> & { id: string; enabled?: number };

async function call<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; data: T; error?: string }> {
  try {
    const response = await apiFetch(`/api${path}`, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
    const data = await response.json().catch(() => ({})) as T & { error?: string };
    return { ok: response.ok, data, error: response.ok ? undefined : (data as { error?: string }).error ?? `Request failed (${response.status}).` };
  } catch (error) {
    return { ok: false, data: {} as T, error: error instanceof Error ? error.message : "Network error." };
  }
}

function useRegistry(path: string, open: boolean) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    const result = await call<Row[]>(path);
    setRows(result.ok && Array.isArray(result.data) ? result.data : []);
    setLoading(false);
  }, [path]);
  useEffect(() => { if (open) void load(); }, [open, load]);
  return { rows, loading, load };
}

export function CapabilitiesHub({ open, onClose, plan }: { open: boolean; onClose: () => void; plan: PlanId }) {
  const [tab, setTab] = useState<Tab>("connectors");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  useEffect(() => {
    const openTab = (event: Event) => { const next = (event as CustomEvent<Tab>).detail; if (next) setTab(next); };
    window.addEventListener("kortexa-hub-tab", openTab);
    return () => window.removeEventListener("kortexa-hub-tab", openTab);
  }, []);
  useEffect(() => setMessage(null), [tab]);

  const active = tabs.find(item => item.id === tab)!;
  const notify = (ok: boolean, text: string) => setMessage({ tone: ok ? "ok" : "error", text });

  return <dialog ref={dialog} className="hub-dialog" aria-labelledby="hub-title" onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="hub-shell">
      <nav className="hub-nav" aria-label="Customize sections">
        <h2 id="hub-title">Customize</h2>
        {tabs.map(item => <button key={item.id} type="button" aria-current={tab === item.id ? "page" : undefined} onClick={() => setTab(item.id)}>
          <CraftIcon name={item.icon} size={16} />{item.label}
          {item.id === "plugins" && plan === "free" && <ProBadge />}
        </button>)}
      </nav>
      <section className="hub-main">
        <header className="hub-head">
          <div><h3>{active.label}</h3><p>{active.blurb}</p></div>
          <button type="button" className="hub-close" aria-label="Close customize" onClick={onClose}><CraftIcon name="close" /></button>
        </header>
        {message && <p className={`hub-message is-${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
        {tab === "connectors" && <Connectors open={open} notify={notify} plan={plan} />}
        {tab === "skills" && <Skills open={open} notify={notify} />}
        {tab === "plugins" && <Plugins open={open} notify={notify} plan={plan} />}
        {tab === "projects" && <Projects open={open} notify={notify} plan={plan} />}
        {tab === "memory" && <Memory open={open} notify={notify} />}
      </section>
    </div>
  </dialog>;
}

type Notify = (ok: boolean, text: string) => void;

function RegistryList({ rows, loading, empty, title, detail, onToggle, onDelete }: {
  rows: Row[]; loading: boolean; empty: string;
  title: (row: Row) => string; detail?: (row: Row) => string;
  onToggle?: (row: Row) => void; onDelete: (row: Row) => void;
}) {
  if (loading) return <div className="craft-skeleton" aria-label="Loading"><span /><span /><span /></div>;
  if (!rows.length) return <p className="hub-empty">{empty}</p>;
  return <ul className="hub-list">{rows.map(row => <li key={row.id} data-disabled={row.enabled === 0 || undefined}>
    <div className="hub-list-copy"><strong>{title(row)}</strong>{detail && <span>{detail(row)}</span>}</div>
    {onToggle && <label className="hub-switch"><input type="checkbox" role="switch" checked={row.enabled !== 0} onChange={() => onToggle(row)} aria-label={`${row.enabled !== 0 ? "Disable" : "Enable"} ${title(row)}`} /><span aria-hidden="true" /></label>}
    <button type="button" className="hub-icon-btn" aria-label={`Remove ${title(row)}`} onClick={() => onDelete(row)}><CraftIcon name="close" size={14} /></button>
  </li>)}</ul>;
}

function useCrud(path: string, open: boolean, notify: Notify) {
  const registry = useRegistry(path, open);
  const toggle = async (row: Row) => {
    const result = await call(`${path}/${row.id}`, { method: "PATCH", body: JSON.stringify({ enabled: row.enabled === 0 }) });
    if (!result.ok) notify(false, result.error!); await registry.load();
  };
  const remove = async (row: Row) => {
    if (!window.confirm("Remove this item? You can add it again later.")) return;
    const result = await call(`${path}/${row.id}`, { method: "DELETE" });
    notify(result.ok, result.ok ? "Removed." : result.error!); await registry.load();
  };
  return { ...registry, toggle, remove };
}

function Connectors({ open, notify, plan }: { open: boolean; notify: Notify; plan: PlanId }) {
  const crud = useCrud("/mcp", open, notify);
  const [name, setName] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    const result = await call<{ id: string }>("/mcp", { method: "POST", body: JSON.stringify({ name, endpoint }) });
    if (result.ok) {
      const discover = await call<{ tools?: unknown[] }>(`/mcp/${result.data.id}/discover`, { method: "POST" });
      notify(true, discover.ok ? `${name} connected.` : `${name} added. Kortexa couldn't list its tools yet: ${discover.error}`);
      setName(""); setEndpoint("");
    } else notify(false, result.error!);
    setBusy(false); await crud.load();
  };
  return <div className="hub-stack">
    <h4 className="hub-subhead">Built into Kortexa</h4>
    <div className="hub-grid">{builtIns.map(item => <div key={item.name} className="hub-card">
      <strong>{item.name}</strong><span>{item.detail}</span>
      <em data-plan={item.status === "Max" ? "max" : undefined}>{item.status === "Max" ? <ProBadge plan="max" /> : item.status}</em>
    </div>)}</div>

    <h4 className="hub-subhead">Your MCP connectors {plan === "free" && <span className="hub-limit">Free: 1 connector</span>}</h4>
    <RegistryList {...crud} empty="No connectors yet. Add an MCP server below." title={row => String(row.name)} detail={row => String(row.endpoint_url ?? "")} onToggle={crud.toggle} onDelete={crud.remove} />

    <form className="hub-form" onSubmit={event => { event.preventDefault(); void add(); }}>
      <h4 className="hub-subhead">Add a custom connector</h4>
      <label>Name<input value={name} onChange={event => setName(event.target.value)} required maxLength={120} placeholder="e.g. Course notes server" /></label>
      <label>MCP server URL<input value={endpoint} onChange={event => setEndpoint(event.target.value)} required type="url" pattern="https://.*" placeholder="https://example.com/mcp" /></label>
      <div className="hub-chips" aria-label="Fill from a known server">{catalog.map(item => <button key={item.name} type="button" onClick={() => { setName(item.name); setEndpoint(item.endpoint); }}>{item.name}</button>)}</div>
      <p className="hub-note">Use an HTTPS endpoint. Servers that need you to sign in with OAuth (GitHub, Notion, Linear and others) can be added, but Kortexa can't complete their sign-in yet, so their tools won't load until that ships.</p>
      <button type="submit" className="hub-primary" disabled={busy || !name || !endpoint}>{busy ? "Connecting…" : "Add connector"}</button>
    </form>
  </div>;
}

const skillTemplate = `---
name: lab-record-format
description: Format lab records with Aim, Apparatus, Procedure, Observation and Result.
---
When the user asks for a lab record, structure it as:
1. Aim
2. Apparatus
3. Procedure (numbered)
4. Observation table
5. Result
`;

function Skills({ open, notify }: { open: boolean; notify: Notify }) {
  const crud = useCrud("/skills", open, notify);
  const [markdown, setMarkdown] = useState("");
  const add = async () => {
    const result = await call<{ slug: string }>("/skills", { method: "POST", body: JSON.stringify({ markdown }) });
    notify(result.ok, result.ok ? `Skill /${result.data.slug} added. Use it by name or let Kortexa pick it.` : result.error!);
    if (result.ok) setMarkdown("");
    await crud.load();
  };
  return <div className="hub-stack">
    <RegistryList {...crud} empty="No custom skills yet." title={row => `/${row.slug}`} detail={row => `${row.description ?? ""} · ~${row.token_cost ?? 0}t when loaded`} onToggle={crud.toggle} onDelete={crud.remove} />
    <form className="hub-form" onSubmit={event => { event.preventDefault(); void add(); }}>
      <h4 className="hub-subhead">Add a skill</h4>
      <label>SKILL.md<textarea value={markdown} onChange={event => setMarkdown(event.target.value)} rows={9} required spellCheck={false} /></label>
      <div className="hub-form-actions">
        <button type="button" className="hub-secondary" onClick={() => setMarkdown(skillTemplate)}>Use example</button>
        <button type="submit" className="hub-primary" disabled={!markdown.trim()}>Add skill</button>
      </div>
    </form>
  </div>;
}

const pluginTemplate = JSON.stringify({ name: "exam-toolkit", version: "1.0.0", description: "Exam prep commands: /pyq-rank, /viva, /cheatsheet", skills: ["exam-sniper", "viva-builder"] }, null, 2);

function Plugins({ open, notify, plan }: { open: boolean; notify: Notify; plan: PlanId }) {
  const crud = useCrud("/plugins", open, notify);
  const [manifest, setManifest] = useState("");
  const install = async () => {
    let parsed: unknown;
    try { parsed = JSON.parse(manifest); } catch { notify(false, "That isn't valid JSON. Check the commas and quotes in plugin.json."); return; }
    const result = await call("/plugins", { method: "POST", body: JSON.stringify({ manifest: parsed }) });
    notify(result.ok, result.ok ? "Plugin installed." : result.error!);
    if (result.ok) setManifest("");
    await crud.load();
  };
  return <div className="hub-stack">
    {plan === "free" && <p className="hub-upsell"><ProBadge /> Installing plugins is part of Kortexa Pro. You can browse and prepare manifests on Free.</p>}
    <RegistryList {...crud} empty="No plugins installed." title={row => String(row.name)} detail={row => `v${row.version} · ${row.description ?? ""}`} onToggle={crud.toggle} onDelete={crud.remove} />
    <form className="hub-form" onSubmit={event => { event.preventDefault(); void install(); }}>
      <h4 className="hub-subhead">Install from plugin.json</h4>
      <label>Manifest<textarea value={manifest} onChange={event => setManifest(event.target.value)} rows={8} required spellCheck={false} /></label>
      <div className="hub-form-actions">
        <button type="button" className="hub-secondary" onClick={() => setManifest(pluginTemplate)}>Use example</button>
        <button type="submit" className="hub-primary" disabled={!manifest.trim()}>Install plugin</button>
      </div>
    </form>
  </div>;
}

function Projects({ open, notify, plan }: { open: boolean; notify: Notify; plan: PlanId }) {
  const registry = useRegistry("/workspaces", open);
  const [name, setName] = useState("");
  const create = async () => {
    const result = await call("/workspaces", { method: "POST", body: JSON.stringify({ name, preset: "study" }) });
    notify(result.ok, result.ok ? `Project "${name}" created.` : result.error!);
    if (result.ok) setName("");
    await registry.load();
  };
  return <div className="hub-stack">
    {registry.loading ? <div className="craft-skeleton"><span /><span /></div>
      : registry.rows.length ? <ul className="hub-list">{registry.rows.map(row => <li key={row.id}><div className="hub-list-copy"><strong>{String(row.name)}</strong><span>{String(row.preset ?? "")} · {String(row.active_mode ?? "")}</span></div></li>)}</ul>
      : <p className="hub-empty">No projects yet. A project keeps its own rules, memory and chats together.</p>}
    <form className="hub-form hub-inline" onSubmit={event => { event.preventDefault(); void create(); }}>
      <label>New project<input value={name} onChange={event => setName(event.target.value)} required maxLength={80} placeholder="e.g. DBMS semester 5" /></label>
      <button type="submit" className="hub-primary" disabled={!name.trim()}>Create</button>
    </form>
    {plan === "free" && <p className="hub-note">Free includes 1 project. Pro gives you unlimited projects.</p>}
  </div>;
}

function Memory({ open, notify }: { open: boolean; notify: Notify }) {
  const crud = useCrud("/memory", open, notify);
  const [content, setContent] = useState("");
  const add = async () => {
    const result = await call("/memory", { method: "POST", body: JSON.stringify({ content, tier: "long_term", category: "profile" }) });
    notify(result.ok, result.ok ? "Kortexa will remember that." : result.error!);
    if (result.ok) setContent("");
    await crud.load();
  };
  return <div className="hub-stack">
    <RegistryList {...crud} empty="Nothing remembered yet." title={row => String(row.content).slice(0, 120)} detail={row => `${row.category} · ${row.tier === "long_term" ? "across all chats" : row.tier}`} onDelete={crud.remove} />
    <form className="hub-form hub-inline" onSubmit={event => { event.preventDefault(); void add(); }}>
      <label>Add a memory<input value={content} onChange={event => setContent(event.target.value)} required maxLength={500} placeholder="e.g. I'm in 5th semester CSE; exams start 12 Jan" /></label>
      <button type="submit" className="hub-primary" disabled={!content.trim()}>Remember</button>
    </form>
  </div>;
}
