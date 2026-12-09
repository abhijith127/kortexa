import { useState } from "react";

export function StepsPanel({ steps }: { steps: string[] }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  return <details className="agent-steps" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Steps <span>{open ? "−" : "+"}</span></summary>
    <ol>{steps.map((step, index) => <li key={`${index}-${step}`}><i aria-hidden="true">✓</i>{step}</li>)}</ol>
  </details>;
}
