import { searchHistory } from "../lib/historySearch";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Conversation } from "../App";

const commands = [
  ["Attendance Guard", "open-attendance-guard"], ["CGPA Predictor", "open-cgpa-predictor"],
  ["3NF / Concept Card", "concept-card"], ["Exam Sniper", "open-exam-sniper"], ["Code Debugger", "open-code-debugger"],
] as const;

export function CommandPalette({ conversations, onClose, onConversation, onConcept, onAsk, actions }: {
  conversations: Conversation[]; onClose: () => void; onConversation: (conversation: Conversation) => void; onConcept: () => void; onAsk: (prompt: string) => void; actions?: { label: string; run: () => void }[];
}) {
  const [closing, setClosing] = useState(false);
  const [query, setQuery] = useState(""); const [active, setActive] = useState(0); const input = useRef<HTMLInputElement>(null);
  const items = useMemo(() => [
    ...(actions ?? []).filter(item => item.label.toLowerCase().includes(query.toLowerCase())),
    ...commands.filter(([label]) => label.toLowerCase().includes(query.toLowerCase())).map(([label, action]) => ({ label, action })),
    ...searchHistory(conversations, query).slice(0, 12).map(item => ({ label: item.title, conversation: item })),
  ], [actions, conversations, query]);
  const panel = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const highlight = useRef<HTMLSpanElement>(null);
  // Grow out of whatever opened the palette. A keyboard shortcut has no trigger, so it grows from the top.
  const trigger = useRef(document.activeElement instanceof HTMLButtonElement ? document.activeElement.getBoundingClientRect() : null);
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const from = trigger.current;
    node.style.transformOrigin = from ? `${from.left + from.width / 2 - node.offsetLeft}px ${from.top + from.height / 2 - node.offsetTop}px` : "top center";
  }, []);
  useLayoutEffect(() => {
    const row = list.current?.querySelectorAll<HTMLButtonElement>(":scope > button")[active];
    const mark = highlight.current;
    if (!mark) return;
    mark.style.opacity = row ? "1" : "0";
    if (!row) return;
    mark.style.width = `${row.offsetWidth}px`;
    mark.style.height = `${row.offsetHeight}px`;
    mark.style.transform = `translate(${row.offsetLeft}px, ${row.offsetTop}px)`;
    row.scrollIntoView({ block: "nearest" });
  }, [active, items]);
  useEffect(() => { input.current?.focus(); }, []);
  const listId = useId();
  // Leaving is 20% quicker than arriving (160ms vs 200ms).
  const dismiss = () => { if (closing) return; setClosing(true); window.setTimeout(onClose, 160); };
  const ask = () => { const prompt = query.trim(); if (prompt) { onClose(); onAsk(prompt); } };
  const choose = (item: typeof items[number]) => {
    if ("conversation" in item) onConversation(item.conversation);
    else if ("run" in item) item.run();
    else if (item.action === "concept-card") onConcept();
    else window.dispatchEvent(new Event(item.action));
    onClose();
  };
  return <div className="command-palette-backdrop" role="presentation" data-closing={closing || undefined} onMouseDown={event => { if (event.target === event.currentTarget) dismiss(); }}>
    <section ref={panel} className="command-palette" role="dialog" aria-modal="true" aria-label="Command palette">
      <input ref={input} role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list" aria-activedescendant={items[active] ? `${listId}-${active}` : undefined} value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} placeholder="Search tools, files, and sessions…" aria-label="Search commands and conversations" onKeyDown={event => {
        if (event.key === "Escape") dismiss();
        if (event.key === "ArrowDown") { event.preventDefault(); setActive(value => Math.max(0, Math.min(value + 1, items.length - 1))); }
        if (event.key === "ArrowUp") { event.preventDefault(); setActive(value => Math.max(0, value - 1)); }
        if (event.key === "Enter") { if (items[active]) choose(items[active]); else ask(); }
      }} />
      <div ref={list} id={listId} role="listbox" aria-label="Results" className="command-palette-list"><span ref={highlight} className="command-palette-highlight" aria-hidden="true" />{!items.length && <div className="command-palette-empty"><p>{query.trim() ? `No match for “${query.trim()}”.` : "Nothing here yet."}</p>{query.trim() && <button type="button" className="glass-button glass-ghost" onClick={ask}>Ask Kortexa</button>}</div>}{items.map((item, index) => <button key={`${item.label}-${index}`} id={`${listId}-${index}`} role="option" aria-selected={index === active} tabIndex={-1} className={index === active ? "is-active" : ""} onMouseEnter={() => setActive(index)} onClick={() => choose(item)}>{item.label}<span>{"conversation" in item ? "Recent" : "Open"}</span></button>)}</div>
    </section>
  </div>;
}
