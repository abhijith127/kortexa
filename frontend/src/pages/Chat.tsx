import { HeaderSlider } from "../components/layout/TopBar";
import { useState } from "react";
import { GlassPanel, GhostButton, Pill } from "../components/ui/Glass";
import type { ReactNode } from "react";
import "./chat.css";

const layouts = [
  { value: "auto", label: "Adaptive" },
  { value: "notch", label: "Focus Notch" },
  { value: "split", label: "Split Canvas" },
  { value: "cockpit", label: "Kernel Cockpit" },
] as const;

export type ChatLayout = typeof layouts[number]["value"];

export function ChatLayoutSwitcher({ layout, onChange }: { layout: ChatLayout; onChange: (layout: ChatLayout) => void }) {
  return <HeaderSlider options={layouts} label="Chat layout" value={layout} onChange={onChange} />;
}

export default function Chat({ layout, adaptiveNote, artifact, onOpenStudio, onSkill, persona, remaining, bank, children, threads, activeThread, onThread, pins, onPin }: {
  layout: Exclude<ChatLayout, "auto">;
  /** Set when Adaptive picked this layout, e.g. "Cockpit · code task". */
  adaptiveNote?: string;
  artifact?: { content: string; render: ReactNode };
  onOpenStudio: (content: string) => void;
  onSkill: (skill: string) => void;
  persona: string;
  remaining: number;
  bank: number;
  children: ReactNode;
  threads: { id: string; title: string }[];
  activeThread?: string;
  onThread: (id: string) => void;
  pins: string[];
  onPin: (id: string) => void;
}) {
  const [quickSkillsOpen, setQuickSkillsOpen] = useState(true);
  const [contextOpen, setContextOpen] = useState(true);
  const pinned = activeThread !== undefined && pins.includes(activeThread);
  return <div className={`chat-layout chat-layout-${layout}`} data-artifact={Boolean(artifact)} data-skills-open={quickSkillsOpen} data-context-open={contextOpen} data-adaptive={Boolean(adaptiveNote)}>
    {adaptiveNote && <span key={adaptiveNote} className="adaptive-layout-note" role="status">{adaptiveNote}</span>}
    {layout === "cockpit" && <GlassPanel as="aside" className="chat-layout-panel chat-skills">
      <button type="button" aria-label={quickSkillsOpen ? "Collapse command rail" : "Expand command rail"} aria-expanded={quickSkillsOpen}
        onClick={() => setQuickSkillsOpen(open => !open)}>{quickSkillsOpen ? "Skill Matrix" : "▤"}</button>
      {quickSkillsOpen && <>
        {[["attendance", "Attendance Guard"], ["cgpa", "CGPA Engine"], ["math", "Math Solver"], ["study-cards", "Concept Cards"]].map(([skill, title]) =>
          <Pill className="at-pill" key={skill} onClick={() => onSkill(`@${skill} `)}>{title}</Pill>)}
        <h2>Pinned Blueprints</h2>
        {activeThread && <button type="button" onClick={() => onPin(activeThread)}>
          {pinned ? "Unpin thread" : "Pin current thread"}
        </button>}
        {threads.filter(thread => pins.includes(thread.id)).map(thread =>
          <button type="button" key={thread.id} aria-current={thread.id === activeThread ? "true" : undefined} onClick={() => onThread(thread.id)}>{thread.title}</button>)}
      </>}
    </GlassPanel>}
    {children}
    {layout === "split" && artifact && <GlassPanel as="aside" className="chat-layout-panel chat-artifacts">
      <header><h2>Artifact &amp; Concept Card Canvas</h2><GhostButton onClick={() => onOpenStudio(artifact.content)}>Promote to Forge</GhostButton></header>
      {artifact.render}
    </GlassPanel>}
    {layout === "cockpit" && <GlassPanel as="aside" className="chat-layout-panel chat-context">
      <button type="button" aria-label={contextOpen ? "Collapse Live Context and Token Bank" : "Expand Live Context and Token Bank"} aria-expanded={contextOpen} onClick={() => setContextOpen(open => !open)}>{contextOpen ? "Context & 25k Rollover Bank" : "◫"}</button>
      {contextOpen && <dl><dt>Persona</dt><dd>{persona}</dd><dt>Rollover bank</dt><dd>{bank.toLocaleString()} / 25,000</dd><dt>Available tokens</dt><dd>{remaining.toLocaleString()}</dd></dl>}
    </GlassPanel>}
  </div>;
}
