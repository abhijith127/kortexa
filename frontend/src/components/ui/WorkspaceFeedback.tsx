import { useEffect, useState } from "react";
import { GhostButton, GlassPanel } from "./Glass";

type Notice = { title: string; detail?: string };
type Entry = Notice & { id: number };
let sequence = 0;

export function notifyWorkspace(notice: Notice) {
  window.dispatchEvent(new CustomEvent<Notice>("kortexa:notice", { detail: notice }));
}

let audio: AudioContext | undefined;
export function workspaceSound(kind: "send" | "complete") {
  try {
    if (JSON.parse(localStorage.getItem("kortexa-preferences") || "{}").workspaceSound !== true) return;
    audio ??= new AudioContext();
    const context = audio;
    void context.resume().then(() => {
      const notes = kind === "send" ? [480] : [523, 659];
      notes.forEach((frequency, index) => {
        const time = context.currentTime + index * .08;
        const tone = context.createOscillator();
        const gain = context.createGain();
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(.001, time);
        gain.gain.exponentialRampToValueAtTime(.035, time + .014);
        gain.gain.exponentialRampToValueAtTime(.001, time + .16);
        tone.connect(gain).connect(context.destination);
        tone.start(time);
        tone.stop(time + .17);
      });
    }).catch(() => undefined);
  } catch { /* Playback is optional. */ }
}

export function WorkspaceFeedback() {
  const [items, setItems] = useState<Entry[]>([]);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const add = (event: Event) => {
      const item = { ...(event as CustomEvent<Notice>).detail, id: ++sequence };
      setItems(current => [item, ...current].slice(0, 20));
      if (!open) setUnread(value => value + 1);
    };
    window.addEventListener("kortexa:notice", add);
    return () => window.removeEventListener("kortexa:notice", add);
  }, [open]);
  return <div className="workspace-notifications" data-unread={unread > 0 || undefined}>
    <GhostButton className="topbar-chip" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open}
      onClick={() => { setOpen(value => !value); setUnread(0); }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M6 10a6 6 0 0 1 12 0c0 5 2 5 2 7H4c0-2 2-2 2-7m4 10h4" />
      </svg>{unread > 0 && <span className="notification-dot" aria-hidden="true" />}
    </GhostButton>
    {open && <GlassPanel className="notification-panel" aria-label="Notifications" onKeyDown={event => {
      if (event.key === "Escape") setOpen(false);
    }}>
      <h2>Notifications</h2>
      {items.length ? <ul>{items.map(item => <li key={item.id}><strong>{item.title}</strong>{item.detail && <p>{item.detail}</p>}</li>)}</ul>
        : <p>Forge updates will appear here.</p>}
    </GlassPanel>}
  </div>;
}

export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  return <div className="profile-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <GlassPanel className="profile-panel" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
      <div className="profile-header"><h2>Keyboard shortcuts</h2><GhostButton autoFocus onClick={onClose}>Close</GhostButton></div>
      <dl className="shortcut-list">
        <dt><kbd>⌘ / Ctrl</kbd> <kbd>K</kbd></dt><dd>Open command palette</dd>
        <dt><kbd>⌘ / Ctrl</kbd> <kbd>/</kbd></dt><dd>Show keyboard shortcuts</dd>
        <dt><kbd>Enter</kbd></dt><dd>Send from the composer</dd>
        <dt><kbd>Shift</kbd> <kbd>Enter</kbd></dt><dd>Insert a new line</dd>
        <dt><kbd>@</kbd> or <kbd>/</kbd></dt><dd>Find a Forge file or command</dd>
        <dt><kbd>Esc</kbd></dt><dd>Close the current menu or dialog</dd>
      </dl>
    </GlassPanel>
  </div>;
}
