import { useEffect, useRef, useState } from "react";

interface AgentStateIndicatorProps {
  isProcessing: boolean;
  actionLabel?: string;
}

export function AgentStateIndicator({ isProcessing, actionLabel }: AgentStateIndicatorProps) {
  const [showDone, setShowDone] = useState(false);
  const wasProcessing = useRef(false);
  const doneTimer = useRef<number | null>(null);

  useEffect(() => {
    if (isProcessing) {
      wasProcessing.current = true;
      setShowDone(false);
      if (doneTimer.current !== null) window.clearTimeout(doneTimer.current);
      return;
    }
    if (!wasProcessing.current) return;
    wasProcessing.current = false;
    setShowDone(true);
    doneTimer.current = window.setTimeout(() => setShowDone(false), 1500);
  }, [isProcessing]);

  useEffect(() => () => {
    if (doneTimer.current !== null) window.clearTimeout(doneTimer.current);
  }, []);

  const state = isProcessing ? (actionLabel ? "acting" : "thinking") : showDone ? "done" : "idle";
  const label = state === "acting" ? actionLabel : state === "thinking" ? "Thinking" : state === "done" ? "Done" : "Ready";

  return (
    <div className={`agent-state-indicator is-${state}`} role="status" aria-live="polite" aria-label={label}>
      <span className="agent-state-mark" aria-hidden="true">{state === "done" ? "✓" : state === "thinking" ? <i /> : state === "acting" ? <i /> : null}</span>
      {state !== "done" && <span className="agent-state-label">{label}</span>}
    </div>
  );
}
