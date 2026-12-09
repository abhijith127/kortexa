import type { VerificationScript } from "./useForge";
import { useEffect, useRef, useState } from "react";
import { GhostButton } from "../ui/Glass";

export type ForgeActivityItem = {
  id: number;
  title: string;
  status: "running" | "success" | "error" | "stopped";
  output?: string;
};

export function ForgeActivity({ items }: { items: readonly ForgeActivityItem[] }) {
  return <section className="forge-activity" aria-label="Tool calls">
    <h2>Activity</h2>
    {items.length === 0 && <p className="empty-state">Tool calls will appear here as Forge works.</p>}
    {items.map(item => <details key={item.id} className="forge-tool-call">
      <summary><span data-status={item.status} aria-label={item.status}>{({ running: "◌", success: "✓", error: "!", stopped: "■" })[item.status]}</span>{item.title}</summary>
      <pre>{item.output || (item.status === "running" ? "Waiting for output…" : "No output.")}</pre>
    </details>)}
  </section>;
}

const colors: Record<number, string> = { 31: "var(--danger)", 32: "var(--success)", 33: "var(--warning)", 36: "var(--accent-primary)", 91: "var(--danger)", 92: "var(--success)" };

export function ForgeTerminal({ entries, onRun, disabled }: { entries: readonly string[]; onRun: (script: VerificationScript) => void; disabled: boolean }) {
  const viewport = useRef<HTMLPreElement>(null);
  const pinned = useRef(true);
  const [jump, setJump] = useState(false);
  function bottom() {
    const element = viewport.current;
    if (element) element.scrollTop = element.scrollHeight;
    pinned.current = true;
    setJump(false);
  }
  useEffect(() => { if (pinned.current) bottom(); }, [entries]);

  let color: string | undefined;
  const segments = entries.join("\n").split(/(\x1b\[[\d;]*m)/);
  return <details className="forge-terminal-pane" onToggle={event => { if (event.currentTarget.open && pinned.current) bottom(); }}>
    <summary>Terminal output</summary>
    <div className="forge-command-actions">{(["typecheck", "lint", "test", "build"] as const).map(script =>
      <GhostButton key={script} disabled={disabled} onClick={() => onRun(script)}>{script}</GhostButton>)}</div>
    <pre ref={viewport} role="log" aria-label="Terminal output" onScroll={event => {
      const target = event.currentTarget;
      pinned.current = target.scrollHeight - target.scrollTop - target.clientHeight < 24;
      setJump(!pinned.current);
    }}>{segments.map((segment, index) => {
      if (index % 2) {
        for (const code of segment.slice(2, -1).split(";").map(Number)) {
          if (code === 0 || code === 39) color = undefined;
          else if (colors[code]) color = colors[code];
        }
        return null;
      }
      return <span key={index} style={{ color }}>{segment}</span>;
    })}{!entries.length && "Run a Forge action or use /test to see output here."}</pre>
    {jump && <GhostButton onClick={bottom}>Jump to bottom</GhostButton>}
  </details>;
}
