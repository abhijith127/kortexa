/**
 * Small, reusable motion primitives for Kortexa's "craft" layer.
 * All of them respect prefers-reduced-motion through `prefersStillness()`.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { prefersStillness } from "./glassMotion";

/** Roll each digit vertically instead of swapping the whole number. */
export function RollingNumber({ value, format = n => n.toLocaleString(), className }: {
  value: number;
  format?: (value: number) => string;
  className?: string;
}) {
  const text = format(value);
  return <span className={`craft-roll ${className ?? ""}`} aria-label={text}>
    {[...text].map((char, index) => /\d/.test(char)
      ? <span key={`${text.length - index}`} className="craft-roll-digit" aria-hidden="true">
          <span className="craft-roll-strip" style={{ "--digit": Number(char) } as CSSProperties}>
            {"0123456789".split("").map(digit => <span key={digit}>{digit}</span>)}
          </span>
        </span>
      : <span key={`${text.length - index}-s`} aria-hidden="true">{char}</span>)}
  </span>;
}

const burstColors = ["#8b7cff", "#5ec8ff", "#4ade80", "#fbbf24", "#f472b6"];

/** Confetti burst from an element; particles travel on curved arcs and clean themselves up. */
export function burst(origin: Element | null, count = 22) {
  if (!origin || prefersStillness()) return;
  const rect = origin.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "craft-burst";
  layer.style.left = `${rect.left + rect.width / 2}px`;
  layer.style.top = `${rect.top + rect.height / 2}px`;
  for (let i = 0; i < count; i++) {
    const piece = document.createElement("i");
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const distance = 46 + Math.random() * 54;
    piece.style.setProperty("--x", `${Math.cos(angle) * distance}px`);
    piece.style.setProperty("--y", `${Math.sin(angle) * distance - 24}px`);
    piece.style.setProperty("--r", `${Math.round(Math.random() * 540 - 270)}deg`);
    piece.style.background = burstColors[i % burstColors.length];
    piece.style.animationDelay = `${Math.random() * 60}ms`;
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1100);
}

/** Shake an element once to signal a rejected action. */
export function shake(element: Element | null) {
  if (!element || prefersStillness()) return;
  element.classList.remove("craft-shake");
  void (element as HTMLElement).offsetWidth;
  element.classList.add("craft-shake");
  window.setTimeout(() => element.classList.remove("craft-shake"), 420);
}

const copyPath = "M9 9h10v10H9zM5 15V5h10";
const checkPath = "m5 12.5 4.5 4.5L19 7.5";

/** Copy button with an in-place, blurred icon + label swap and a drawn check. */
export function CopyButton({ text, className = "", label = "Copy" }: { text: string; className?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return <button type="button" className={`craft-copy ${className}`} data-copied={copied || undefined}
    aria-label={copied ? "Copied to clipboard" : `${label} to clipboard`}
    onClick={async () => {
      try {
        await navigator.clipboard?.writeText(text);
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1800);
      } catch { /* Clipboard can be blocked; the button simply stays in its idle state. */ }
    }}>
    <span className="craft-swap" aria-hidden="true">
      <svg data-state="idle" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={copyPath} /></svg>
      <svg data-state="done" className="craft-check" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={checkPath} pathLength={1} /></svg>
    </span>
    <span className="craft-swap craft-swap-text" aria-hidden="true">
      <span data-state="idle">{label}</span>
      <span data-state="done">Copied</span>
    </span>
  </button>;
}

const icons: Record<string, string> = {
  plus: "M12 5v14M5 12h14",
  edit: "M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4",
  thumbUp: "M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.4l-1.4 7a2 2 0 0 1-2 1.6H7",
  thumbDown: "M7 13V4H4v9zM7 13l4 8a2 2 0 0 0 3-2l-1-4h5a2 2 0 0 0 2-2.4l-1.4-7a2 2 0 0 0-2-1.6H7",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  star: "m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z",
  close: "M6 6l12 12M18 6 6 18",
  signout: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10",
  library: "M4 5h4v14H4zM10 5h4v14h-4zM16 6l3.5-1 2 13.5-3.5 1z",
  mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  micOn: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3M2 9v4M22 9v4",
  send: "M12 19V5M5 12l7-7 7 7",
  stop: "M7 7h10v10H7z",
  plug: "M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4",
  puzzle: "M10 3h4v3a2 2 0 1 0 4 0V3h3v7h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3v-7h3a2 2 0 1 0 0-4H3V3h7z",
  folder: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  brain: "M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V4.5A2.5 2.5 0 0 0 9 4zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z",
  hook: "M12 3v10a4 4 0 1 1-4-4",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  check: "m5 12.5 4.5 4.5L19 7.5",
  bolt: "M13 3 5 14h6l-1 7 8-11h-6z",
  calendar: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 3v4M16 3v4M4 10h16",
};

export function CraftIcon({ name, size = 16, filled = false }: { name: keyof typeof icons | string; size?: number; filled?: boolean }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name] ?? icons.plus} /></svg>;
}
