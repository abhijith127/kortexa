import { useEffect, useRef } from "react";
import type { StudentMemory } from "../hooks/useStudentMemories";

export function ProactiveNudgeCard({ nudge, onDismiss }: { nudge: StudentMemory; onDismiss: (id: string) => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (root.current && !root.current.contains(event.target as Node)) onDismiss(nudge.id); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [nudge.id, onDismiss]);
  return <aside ref={root} className={`proactive-nudge nudge-${nudge.kind}`} role="status">
    <span className="proactive-nudge-mark" aria-hidden="true">{nudge.kind === "attendance" ? "⌁" : "◷"}</span>
    <div><strong>{nudge.label}</strong><small>{nudge.detail}</small></div>
    <button type="button" aria-label="Dismiss alert" onClick={() => onDismiss(nudge.id)}>×</button>
  </aside>;
}
