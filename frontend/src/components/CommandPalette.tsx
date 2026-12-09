import { searchHistory } from "../lib/historySearch";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Conversation } from "../App";

const commands = [
  ["Attendance Guard", "open-attendance-guard"], ["CGPA Predictor", "open-cgpa-predictor"],
  ["3NF / Concept Card", "concept-card"], ["Exam Sniper", "open-exam-sniper"], ["Code Debugger", "open-code-debugger"],
] as const;

export function CommandPalette({ conversations, onClose, onConversation, onConcept, actions }: {
  conversations: Conversation[]; onClose: () => void; onConversation: (conversation: Conversation) => void; onConcept: () => void; actions?: { label: string; run: () => void }[];
}) {
  const [query, setQuery] = useState(""); const [active, setActive] = useState(0); const input = useRef<HTMLInputElement>(null);
  const items = useMemo(() => [
    ...(actions ?? []).filter(item => item.label.toLowerCase().includes(query.toLowerCase())),
    ...commands.filter(([label]) => label.toLowerCase().includes(query.toLowerCase())).map(([label, action]) => ({ label, action })),
    ...searchHistory(conversations, query).slice(0, 12).map(item => ({ label: item.title, conversation: item })),
  ], [actions, conversations, query]);
  useEffect(() => { input.current?.focus(); }, []);
  const choose = (item: typeof items[number]) => {
    if ("conversation" in item) onConversation(item.conversation);
    else if ("run" in item) item.run();
    else if (item.action === "concept-card") onConcept();
    else window.dispatchEvent(new Event(item.action));
    onClose();
  };
  return <div className="command-palette-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="command-palette" role="dialog" aria-modal="true" aria-label="Command palette">
      <input ref={input} value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} placeholder="Search tools, files, and sessions…" aria-label="Search commands and conversations" onKeyDown={event => {
        if (event.key === "Escape") onClose();
        if (event.key === "ArrowDown") { event.preventDefault(); setActive(value => Math.min(value + 1, items.length - 1)); }
        if (event.key === "ArrowUp") { event.preventDefault(); setActive(value => Math.max(0, value - 1)); }
        if (event.key === "Enter" && items[active]) choose(items[active]);
      }} />
      <div className="command-palette-list">{items.map((item, index) => <button key={`${item.label}-${index}`} className={index === active ? "is-active" : ""} onMouseEnter={() => setActive(index)} onClick={() => choose(item)}>{item.label}<span>{"conversation" in item ? "Recent" : "Open"}</span></button>)}</div>
    </section>
  </div>;
}
