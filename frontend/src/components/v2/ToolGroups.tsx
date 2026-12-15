import { useEffect, useRef, useState, type ReactNode } from "react";
import { countToolUse, flyToComposer, toolUsage } from "../../lib/agentTyping";

export type ToolGroupId = "create" | "study" | "research" | "code";
export type ToolItem = {
  id: string;
  group: ToolGroupId;
  label: string;
  cost?: string;
  hint?: string;
  icon?: ReactNode;
  /** Text that flies into the prompt box when the tool fills it. */
  fly?: string;
  run: () => void;
};

const groupMeta: Record<ToolGroupId | "usual", { label: string; icon: ReactNode }> = {
  create: { label: "Create", icon: <path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" /> },
  study: { label: "Study", icon: <><path d="M3 9l9-4 9 4-9 4z" /><path d="M7 11v4c0 1.5 2.2 3 5 3s5-1.5 5-3v-4" /></> },
  research: { label: "Research", icon: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5M8 11h6M11 8v6" /></> },
  code: { label: "Code", icon: <path d="M9 8l-4 4 4 4M15 8l4 4-4 4" /> },
  usual: { label: "Your usual", icon: <><path d="M12 7v5l3 2" /><path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7M4 4v4.7h4.7" /></> },
};

/**
 * Tools under the prompt box, grouped so there are 5 choices instead of 12 (Hick's law)
 * and no tray holds more than 7 (Miller's law). "Your usual" lists the tools used most on this device.
 */
export function ToolGroups({ items, studyLabel = "Study" }: { items: ToolItem[]; studyLabel?: string }) {
  const [open, setOpen] = useState<ToolGroupId | "usual" | null>(null);
  const [usage, setUsage] = useState(toolUsage);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", close); };
  }, [open]);

  const usual = [...items].filter(item => usage[item.id]).sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0)).slice(0, 4);
  const groups = (["create", "study", "research", "code"] as const).filter(group => items.some(item => item.group === group));
  const tray = open === "usual" ? usual : items.filter(item => item.group === open);

  const use = (item: ToolItem, from: HTMLElement) => {
    countToolUse(item.id); setUsage(toolUsage()); setOpen(null);
    if (item.fly) flyToComposer(from, item.fly);
    item.run();
  };

  return <div className="v2-tools" ref={root}>
    <div className="v2-tool-groups" role="group" aria-label="Tools">
      {[...groups, ...(usual.length ? ["usual" as const] : [])].map(group => {
        const only = group !== "usual" ? items.filter(item => item.group === group) : [];
        const single = only.length === 1 ? only[0] : undefined;
        return <button key={group} type="button" className="v2-tool-group" aria-expanded={single ? undefined : open === group}
          data-open={open === group || undefined}
          onClick={event => single ? use(single, event.currentTarget) : setOpen(value => value === group ? null : group)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{groupMeta[group].icon}</svg>
          {group === "study" ? studyLabel : groupMeta[group].label}
        </button>;
      })}
    </div>
    {open && tray.length > 0 && <div className="v2-tool-tray" role="menu" aria-label={open === "study" ? studyLabel : groupMeta[open].label}>
      {tray.map((item, index) => <button key={item.id} type="button" role="menuitem" style={{ "--i": index } as React.CSSProperties}
        title={item.hint} onClick={event => use(item, event.currentTarget)}>
        {item.icon}<span>{item.label}</span>{item.cost && <small data-zero={item.cost === "0t" || undefined}>{item.cost}</small>}
      </button>)}
    </div>}
  </div>;
}
