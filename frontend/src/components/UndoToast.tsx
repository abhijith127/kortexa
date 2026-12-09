import { useEffect, useState } from "react";
import { GlassCard, GhostButton } from "./ui/Glass";
import { prefersStillness } from "./ui/glassMotion";

type UndoAction = { label: string; undo: () => void | Promise<void> };

export function UndoToast() {
  const [action, setAction] = useState<UndoAction | null>(null);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [undoing, setUndoing] = useState(false);
  useEffect(() => {
    const listen = (event: Event) => {
      setError("");
      setLeaving(false);
      setUndoing(false);
      setAction((event as CustomEvent<UndoAction>).detail);
    };
    window.addEventListener("kortexa-undoable", listen);
    return () => window.removeEventListener("kortexa-undoable", listen);
  }, []);
  useEffect(() => {
    if (!action || undoing) return;
    const timer = window.setTimeout(() => setLeaving(true), 6000);
    return () => window.clearTimeout(timer);
  }, [action, undoing]);
  useEffect(() => {
    if (!action || !leaving) return;
    const timer = window.setTimeout(() => setAction(null), prefersStillness() ? 0 : 120);
    return () => window.clearTimeout(timer);
  }, [action, leaving]);
  if (!action) return null;
  return <GlassCard as="div" className="undo-toast" role={error ? "alert" : "status"} data-leaving={leaving || undefined}>
    <span>{error || action.label}</span>
    <GhostButton loading={undoing} disabled={leaving} onClick={async () => {
      setUndoing(true);
      try {
        await action.undo();
        setAction(current => current === action ? null : current);
      } catch (undoError) {
        setError(undoError instanceof Error ? undoError.message : "Undo could not be completed.");
      } finally {
        setUndoing(false);
      }
    }}>Undo</GhostButton>
  </GlassCard>;
}
