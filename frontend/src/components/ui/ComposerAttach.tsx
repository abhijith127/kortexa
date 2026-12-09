import { useEffect, useId, useRef, useState } from "react";
import { GhostButton } from "./Glass";

export function ComposerAttach({ disabled, accept, onUpload, onMention, onSnippet, onVoice }: {
  disabled?: boolean;
  accept?: string;
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onMention?: () => void;
  onSnippet: () => void;
  onVoice?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !anchor.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return <div className="shared-attach" ref={anchor} onKeyDown={event => {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
    trigger.current?.focus();
  }}>
    <GhostButton ref={trigger} disabled={disabled} aria-label="Add to composer" aria-expanded={open}
      aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>+</GhostButton>
    <input ref={input} type="file" accept={accept} hidden onChange={event => { onUpload(event); setOpen(false); }} />
    {open && <div className="shared-attach-menu" id={id} role="group" aria-label="Add to composer">
      <GhostButton onClick={() => input.current?.click()}>Upload file / image</GhostButton>
      {onMention && <GhostButton onClick={() => { setOpen(false); onMention(); }}>Mention a project file</GhostButton>}
      <GhostButton onClick={() => { setOpen(false); onSnippet(); }}>Insert code snippet</GhostButton>
      {onVoice && <GhostButton onClick={() => { setOpen(false); onVoice(); }}>Voice input</GhostButton>}
    </div>}
  </div>;
}
