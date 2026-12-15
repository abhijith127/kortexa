/**
 * What the user sees around an agent run: working state, finished check,
 * token count-up and on-device answer feedback.
 */
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { OutputRenderer } from "../OutputRenderer";
import { useTypewriter } from "./typewriter";
import { CraftIcon } from "../ui/craft";
import { prefersStillness } from "../ui/glassMotion";
import type { RoutePreview } from "../../lib/routePreview";

/** Keeps the end of a growing answer in view, unless the reader has scrolled away. */
function useFollow(ref: React.RefObject<HTMLElement>, trigger: unknown) {
  useEffect(() => {
    const node = ref.current;
    if (node && node.getBoundingClientRect().top < window.innerHeight + 120) node.scrollIntoView({ block: "nearest" });
  }, [ref, trigger]);
}

function waitingLabel(seconds: number, label?: string) {
  if (seconds >= 20) return "Taking longer than usual. Keep waiting, or stop.";
  if (seconds >= 8) return "Still working…";
  return label || "Thinking…";
}

/** Text that types itself in, with the same formatting as a finished answer. */
function LiveText({ text }: { text: string }) {
  const { shown } = useTypewriter(text, true);
  const end = useRef<HTMLDivElement>(null);
  useFollow(end, shown.length);
  return <div className="typed-answer is-typing"><OutputRenderer output={shown} /><div ref={end} /></div>;
}

export function WorkingState({ label, route, partial }: { label?: string; route: RoutePreview | null; partial: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <div className="assistant-thinking agent-working">
    <div className="agent-working-head" role="status">
      <i className="agent-live-dot" aria-hidden="true" />
      <span className="glass-thinking">{partial ? "Writing…" : waitingLabel(seconds, label)}</span>
      {route && <span className={`agent-working-route${route.zero ? " is-zero" : ""}`}>{route.zero ? route.label : "AI model"}</span>}
      {partial && <span className="agent-working-count" aria-hidden="true">≈{Math.max(1, Math.round(partial.length / 4)).toLocaleString()} tokens</span>}
      {seconds > 0 && <time aria-hidden="true">{seconds}s</time>}
    </div>
    {partial
      ? <LiveText text={partial} />
      : <div className="craft-skeleton" aria-hidden="true"><span /><span /><span /></div>}
  </div>;
}

/**
 * A finished answer. Fresh ones type in word by word (click or Esc to skip);
 * the action row appears once the last word lands.
 */
export function TypedAnswer({ output, blocks, actions, onVerify, animate }: {
  output: string;
  blocks: ComponentProps<typeof OutputRenderer>["blocks"];
  actions?: ReactNode;
  onVerify?: (share?: boolean) => unknown;
  animate: boolean;
}) {
  const { shown, caughtUp, skip } = useTypewriter(output, animate);
  const end = useRef<HTMLDivElement>(null);
  useFollow(end, shown.length);
  useEffect(() => {
    if (caughtUp) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") skip(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [caughtUp, skip]);
  return <div className={`typed-answer${caughtUp ? "" : " is-typing"}`} aria-busy={!caughtUp} onPointerDown={() => { if (!caughtUp) skip(); }}>
    <OutputRenderer output={shown} blocks={caughtUp ? blocks : undefined} actions={caughtUp ? actions : undefined} onVerify={caughtUp ? onVerify : undefined} />
    <div ref={end} />
  </div>;
}

/** Appears when you scroll up while an answer is being written. */
export function JumpToLatest({ active, target }: { active: boolean; target: React.RefObject<HTMLElement> }) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!active) { setAway(false); return; }
    let scroller: HTMLElement | Document = document;
    for (let node = target.current?.parentElement; node; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight) { scroller = node; break; }
    }
    const measure = () => {
      const end = target.current?.getBoundingClientRect().top ?? 0;
      setAway(end > window.innerHeight + 240);
    };
    scroller.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => scroller.removeEventListener("scroll", measure);
  }, [active, target]);
  if (!active || !away) return null;
  return createPortal(<button type="button" className="agent-jump" onClick={() => target.current?.scrollIntoView({ block: "end", behavior: "smooth" })}>
    <CraftIcon name="send" size={14} />Jump to latest
  </button>, document.body);
}

export function DoneMark() {
  return <span className="agent-done" role="status">
    <svg className="craft-check is-on" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" pathLength={1} /></svg>
    Done
  </span>;
}

/** Counts from zero once for a fresh answer; older answers show the value straight away. */
export function CountUp({ value, active }: { value: number; active: boolean }) {
  const [shown, setShown] = useState(() => active && !prefersStillness() ? 0 : value);
  useEffect(() => {
    if (!active || prefersStillness()) { setShown(value); return; }
    let frame = 0;
    const started = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, now - started) / 600);
      setShown(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // Frames pause in background tabs, so always land on the real number.
    const settle = window.setTimeout(() => setShown(value), 700);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(settle); };
  }, [value, active]);
  return <span aria-label={value.toLocaleString()}>{shown.toLocaleString()}</span>;
}

type Rating = "up" | "down";

/** Ratings stay in this browser: they are not part of the synced conversation. */
export function AnswerFeedback({ userId, answerKey }: { userId: string; answerKey: string }) {
  const storageKey = `kortexa-feedback:${userId}`;
  const read = (): Record<string, Rating> => {
    try { return JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch { return {}; }
  };
  const [rating, setRating] = useState<Rating | undefined>(() => read()[answerKey]);
  useEffect(() => { setRating(read()[answerKey]); }, [answerKey]);
  const rate = (next: Rating) => {
    const value = rating === next ? undefined : next;
    setRating(value);
    try {
      const all = read();
      delete all[answerKey];
      if (value) all[answerKey] = value;
      localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-200))));
    } catch { /* Storage can be full or blocked; the button still reflects the choice. */ }
  };
  return <span className="agent-feedback" role="group" aria-label="Rate this answer">
    {(["up", "down"] as const).map(option => <button key={option} type="button" aria-pressed={rating === option}
      aria-label={option === "up" ? "Good answer" : "Bad answer"} title={`${option === "up" ? "Good" : "Bad"} answer (saved on this device)`} onClick={() => rate(option)}>
      <CraftIcon name={option === "up" ? "thumbUp" : "thumbDown"} size={14} />
    </button>)}
  </span>;
}

/** Short stable id for one answer. */
export function answerKey(conversationId: string, index: number, output: string): string {
  let hash = 0;
  for (let i = 0; i < output.length; i++) hash = (Math.imul(hash, 31) + output.charCodeAt(i)) | 0;
  return `${conversationId}:${index}:${hash >>> 0}`;
}

/** Links the answer cites, as a row of site names under it. */
export function SourcesRow({ text }: { text: string }) {
  const sources = useMemo(() => {
    const seen = new Map<string, string>();
    for (const match of text.matchAll(/https?:\/\/[^\s)\]>"']+/g)) {
      try {
        const url = new URL(match[0].replace(/[.,;:]+$/, ""));
        if (!seen.has(url.hostname)) seen.set(url.hostname, url.href);
      } catch { /* not a link */ }
    }
    return [...seen].slice(0, 6);
  }, [text]);
  if (sources.length === 0) return null;
  return <nav className="agent-sources" aria-label="Sources">
    <span>Sources</span>
    {sources.map(([host, href]) => <a key={host} href={href} target="_blank" rel="noreferrer noopener">{host.replace(/^www\./, "")}</a>)}
  </nav>;
}
