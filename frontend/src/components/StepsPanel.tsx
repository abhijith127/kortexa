import type { CSSProperties } from "react";

export function StepsPanel({ steps }: { steps: string[] }) {
  if (!steps.length) return null;
  return <details className="agent-steps">
    <summary>Steps <span className="agent-steps-count">{steps.length}</span><i aria-hidden="true" className="agent-steps-chevron">›</i></summary>
    <ol>{steps.map((step, index) => <li key={`${index}-${step}`} style={{ "--step": Math.min(index, 8) } as CSSProperties}><i aria-hidden="true">✓</i>{step}</li>)}</ol>
  </details>;
}
