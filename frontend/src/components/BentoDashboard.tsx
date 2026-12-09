import { LiquidGlassSlider } from "./ui/LiquidGlassSlider";
import { useMemo, useState } from "react";
import { WorkspaceIcon } from "./WorkspaceIcon";

type Mode = "student" | "family";
type Alias = "AUTO" | "kortexa-fast" | "kortexa-coder" | "kortexa-vision" | "kortexa-audio" | "kortexa-image";
type ToolPreview = { name: string; icon: string; group: string; prompt: string };

const previews: ToolPreview[] = [
  { name: "SM-2 Flashcards", icon: "▧", group: "Chat & Study", prompt: "Create SM-2 spaced repetition flashcards for: " },
  { name: "Note Summarizer", icon: "≋", group: "Chat & Study", prompt: "Summarize these notes into high-yield bullet points: " },
  { name: "Audio Reader", icon: "◖))", group: "Chat & Study", prompt: "Read these study notes aloud: " },
  { name: "Voice-to-PPT", icon: "▤", group: "Docs & Media", prompt: "Create a presentation structure on: " },
  { name: "Photo Solver", icon: "⌗", group: "Docs & Media", prompt: "Solve and explain the math in this photo: " },
  { name: "Lab Builder", icon: "⚗", group: "Code & Labs", prompt: "Create a lab procedure for: " },
  { name: "Exam Sniper", icon: "◎", group: "Automations", prompt: "Rank these exam questions by difficulty and importance" },
  { name: "DSA Visualizer", icon: "⌘", group: "Code & Labs", prompt: "Visualize this data structure or algorithm: " },
];
const filters = ["All", "Chat & Study", "Code & Labs", "Docs & Media", "Automations"] as const;
const aliases: Alias[] = ["AUTO", "kortexa-fast", "kortexa-coder", "kortexa-vision", "kortexa-audio", "kortexa-image"];

interface BentoDashboardProps {
  mode: Mode;
  alias: Alias;
  tokensUsed: number;
  tokensRemaining: number;
  recentConversationCount: number;
  usageByAlias: Record<string, number>;
  onAliasChange: (alias: Alias) => void;
  onModeChange: (mode: Mode) => void;
  onChat: () => void;
  onOpenTools: (filter?: string) => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onSelectFeature: (name: string, prompt: string) => void;
}

export function BentoDashboard(props: BentoDashboardProps) {
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [routeOpen, setRouteOpen] = useState(false);
  const recent = useMemo(() => {
    try { return JSON.parse(localStorage.getItem("kortexa-recent-tools") || "[]") as string[]; } catch { return []; }
  }, []);
  const visiblePreviews = filter === "All" ? previews : previews.filter(item =>
    item.group === filter,
  );
  const usedTotal = Math.max(0, props.tokensUsed);
  const chartValues = [
    { name: "kortexa-fast", value: props.usageByAlias["kortexa-fast"] || 0, color: "blue" },
    { name: "kortexa-coder", value: props.usageByAlias["kortexa-coder"] || 0, color: "violet" },
    { name: "kortexa-vision", value: (props.usageByAlias["kortexa-vision"] || 0) + (props.usageByAlias["kortexa-audio"] || 0), color: "cyan" },
    { name: "0-Token Local Tools", value: props.usageByAlias["local"] || 0, color: "mint" },
  ];
  const maxChart = Math.max(1, ...chartValues.map(item => item.value));
  const chooseTool = (name: string, prompt: string) => {
    try {
      const previous = JSON.parse(localStorage.getItem("kortexa-recent-tools") || "[]") as string[];
      localStorage.setItem("kortexa-recent-tools", JSON.stringify([name, ...previous.filter(item => item !== name)].slice(0, 8)));
    } catch { /* Tool launch remains available when storage is disabled. */ }
    props.onSelectFeature(name, prompt);
  };

  return (
    <div className="bento-dashboard-frame">
      <nav className="studio-icon-rail" aria-label="Studio navigation">
        <button className="rail-brand" type="button" onClick={props.onChat} title="Kortexa home">k</button>
        <span className="rail-divider" />
        <button type="button" onClick={props.onChat} title="Chat stream" aria-label="Chat stream">◉</button>
        <button type="button" className="is-active" onClick={() => props.onOpenTools("Chat & Study")} title="Chat, Reasoning & Knowledge" aria-label="Chat, Reasoning and Knowledge">✧</button>
        <button type="button" onClick={() => props.onOpenTools("Code & Labs")} title="Code, Labs, Docs & Media" aria-label="Code, Labs, Docs and Media">⌘</button>
        <button type="button" onClick={() => props.onOpenTools("Automations")} title="Automations, Planning & Daily Briefs" aria-label="Automations and planning">⏱</button>
        <div className="studio-rail-spacer" />
        <button type="button" onClick={props.onOpenProfile} title="Profile and settings" aria-label="Profile and settings">⚙</button>
        <button type="button" onClick={props.onSignOut} title="Sign out" aria-label="Sign out">↗</button>
      </nav>

      <main className="bento-main">
        <div className="bento-heading-row">
          <div><span className="eyebrow">KORTEXA / STUDIO</span><h1>Your command center</h1><p>One calm space for ideas, study, and getting things done.</p></div>
          <div className="bento-space-switch" role="group" aria-label="Choose workspace">
            <LiquidGlassSlider label="Workspace" value={props.mode} onChange={props.onModeChange} options={[{ value: "student", label: "Student" }, { value: "family", label: "Personal" }]} />
          </div>
        </div>

        <div className="bento-grid">
          <section className="bento-card bento-explore">
            <span className="bento-card-icon">✳</span><span className="eyebrow">A GOOD PLACE TO START</span>
            <h2>Explore Kortexa Studio</h2><p>Browse all three tool sections and explore your 0-Token utilities.</p>
            <button className="bento-inline-action" type="button" title="Browse all Studio tools" onClick={() => props.onOpenTools()}>Browse all tools <span>↗</span></button>
          </section>

          <section className="bento-card bento-router-card">
            <div className="bento-router-head"><span className="router-live-dot" /><span>ACTIVE MODEL ROUTER</span><button type="button" aria-expanded={routeOpen} onClick={() => setRouteOpen(value => !value)}>{routeOpen ? "Close" : "Switch"}</button></div>
            <strong>{props.alias}</strong><p>{props.alias === "AUTO" ? "Smart routing across your available provider pool" : props.alias === "kortexa-audio" || props.alias === "kortexa-image" ? "Modality-specific alias; ordinary text keeps task-aware routing" : "Your saved default for general requests"}</p>
            <div className="router-pool"><span>Groq</span><i /> <span>Provider fallback enabled</span><b>Routing</b></div>
            {routeOpen && <LiquidGlassSlider label="Routing alias" value={props.alias} onChange={value => { props.onAliasChange(value); setRouteOpen(false); }} options={aliases.map(value => ({ value, label: value }))} />}
          </section>

          <section className="bento-card bento-hero">
            <div className="bento-hero-orb" aria-hidden="true" /><span className="eyebrow">MADE FOR YOUR DAY</span>
            <h2>Kortexa Studio<br /><em>& 7:30 AM Daily Brief</em></h2>
            <p>{props.mode === "student" ? "Your study space, tools, and daily priorities in one place." : "Your personal space for plans, ideas, and useful tools."}</p>
            <div className="bento-hero-footer"><span className="bento-context-pill">{props.mode === "student" ? "Student focus" : "Personal space"}</span><button type="button" title="Open Studio tools" onClick={() => props.onOpenTools()}>Launch Studio ↗</button></div>
          </section>

          <section className="bento-card bento-analytics">
            <div className="bento-card-heading"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>Usage & token graph</h2></div><span className="usage-stat">{usedTotal.toLocaleString()} <small>used</small></span></div>
            <div className="bento-chart" aria-label="Token usage by virtual alias">
              {chartValues.map(item => <div className="bento-chart-column" key={item.name} title={`${item.name}: ${item.value.toLocaleString()} tokens`}><span className="bento-chart-value">{item.value.toLocaleString()}</span><div className={`bento-chart-bar ${item.color} ${item.value === 0 ? "is-empty" : "is-used"}`} style={{ height: `${item.value === 0 ? 100 : Math.max(10, item.value / maxChart * 100)}%` }} /><small>{item.name.replace("kortexa-", "").replace("0-Token Local Tools", "Local")}</small></div>)}
            </div>
            {chartValues.some(item => item.value === 0) && <small className="bento-no-usage">No usage yet for dashed categories</small>}
            <div className="bento-usage-footer"><span>{Math.max(0, props.tokensRemaining).toLocaleString()} tokens remaining</span><span>·</span><span>{props.recentConversationCount} recent conversations</span></div>
          </section>

          <section className="bento-card bento-showcase">
            <div className="bento-card-heading"><div><span className="eyebrow">A FEW USEFUL SHORTCUTS</span><h2>Explore your tools</h2></div><button type="button" className="bento-text-action" onClick={() => props.onOpenTools()}>See all →</button></div>
            <LiquidGlassSlider label="Filter tool previews" value={filter} onChange={setFilter} options={filters.map(value => ({ value, label: value }))} />
            <div className="bento-tool-row">{visiblePreviews.map(tool => <article className="bento-tool-preview" key={tool.name} title={`Open ${tool.name}`}><span><WorkspaceIcon name={tool.name} /></span><small>{tool.group}</small><strong>{tool.name}</strong><button type="button" title={`Try ${tool.name}`} onClick={() => chooseTool(tool.name, tool.prompt)}>Try <span>↗</span></button></article>)}</div>
          </section>
        </div>

        {recent.length > 0 && <section className="bento-recent-strip"><span className="eyebrow">RECENTLY USED</span>{recent.slice(0, 5).map(name => <button type="button" key={name} onClick={() => chooseTool(name, `Use ${name} to help me with: `)}>{name}<span>↗</span></button>)}</section>}
      </main>
    </div>
  );
}
