import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { KortexaMark } from "../components/brand/KortexaMark";
import { useTypewriter } from "../components/agent/typewriter";
import { prefersStillness } from "../components/ui/glassMotion";

/* ---------- Words that fly: the prompt's words leave the box and travel to the sign-in card ---------- */
export type StreamHandle = { emit: (words: string[], from: HTMLElement) => void };

type Particle = { el: HTMLElement; ax: number; ay: number; c1x: number; c1y: number; c2x: number; c2y: number; bx: number; by: number; delay: number; dur: number; wiggle: number; freq: number; ease: (t: number) => number; start: number };
const eases = [
  (t: number) => 0.5 - Math.cos(Math.PI * t) / 2,                 // sine in-out
  (t: number) => 1 - Math.pow(1 - t, 3),                          // cubic out
  (t: number) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), // cubic in-out
];
const rand = (min: number, max: number) => min + Math.random() * (max - min);

export const TokenStream = forwardRef<StreamHandle, { target: RefObject<HTMLElement> }>(function TokenStream({ target }, ref) {
  const layer = useRef<HTMLDivElement>(null);
  const live = useRef<Particle[]>([]);
  const frame = useRef(0);

  const tick = (now: number) => {
    const next: Particle[] = [];
    for (const p of live.current) {
      const t = (now - p.start - p.delay) / p.dur;
      if (t >= 1) { p.el.remove(); continue; }
      next.push(p);
      if (t <= 0) continue;
      const e = p.ease(t), u = 1 - e;
      const x = u * u * u * p.ax + 3 * u * u * e * p.c1x + 3 * u * e * e * p.c2x + e * e * e * p.bx;
      const y = u * u * u * p.ay + 3 * u * u * e * p.c1y + 3 * u * e * e * p.c2y + e * e * e * p.by;
      const sway = Math.sin(t * Math.PI * p.freq) * p.wiggle * Math.sin(t * Math.PI);
      const scale = 0.92 + 0.16 * Math.sin(t * Math.PI);
      p.el.style.transform = `translate3d(${x}px, ${y + sway}px, 0) translate(-50%, -50%) scale(${scale})`;
      p.el.style.opacity = String(Math.min(t / 0.12, 1) * Math.min((1 - t) / 0.2, 1));
    }
    live.current = next;
    frame.current = next.length ? requestAnimationFrame(tick) : 0;
  };

  useImperativeHandle(ref, () => ({
    emit(words, from) {
      const root = layer.current, to = target.current;
      if (!root || !to || prefersStillness() || document.hidden) return;
      const box = root.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const ax = a.left + a.width / 2 - box.left, ay = a.top + a.height / 2 - box.top;
      const bx = b.left + b.width / 2 - box.left, by = b.top + b.height * 0.3 - box.top;
      const now = performance.now();
      words.slice(0, 8).forEach((word, i) => {
        const el = document.createElement("span");
        el.className = "lp-token"; el.textContent = word; root.append(el);
        const arc = rand(70, 210) * (Math.random() < .5 ? -1 : 1);
        live.current.push({
          el, ax, ay, bx: bx + rand(-50, 50), by: by + rand(-30, 70),
          c1x: ax + (bx - ax) * rand(.15, .4), c1y: ay + arc, c2x: ax + (bx - ax) * rand(.6, .85), c2y: by - arc * rand(.4, 1),
          delay: i * rand(90, 150), dur: rand(1500, 2600), wiggle: rand(6, 20), freq: Math.round(rand(1, 3)), ease: eases[i % eases.length], start: now,
        });
      });
      to.dataset.pulse = "true";
      window.setTimeout(() => { delete to.dataset.pulse; }, 3200);
      if (!frame.current) frame.current = requestAnimationFrame(tick);
    },
  }));
  useEffect(() => () => { cancelAnimationFrame(frame.current); live.current.forEach(p => p.el.remove()); live.current = []; }, []);
  return <div className="lp-stream" ref={layer} aria-hidden="true" />;
});

/* ---------- The prompt box that sends itself ---------- */
export type Phrase = { word: string; prompt: string; reply: string; cost: string; zero?: boolean };

function Reply({ phrase, onFinished }: { phrase: Phrase; onFinished: () => void }) {
  const { shown, caughtUp } = useTypewriter(phrase.reply, true);
  useEffect(() => { if (caughtUp) onFinished(); }, [caughtUp, onFinished]);
  return <div className="lp-reply">
    <div className="lp-reply-head"><KortexaMark size={20} /><span>Kortexa</span></div>
    <p>{shown}{!caughtUp && <i className="lp-caret" />}</p>
    {caughtUp && <footer><b data-zero={phrase.zero || undefined}>{phrase.cost}</b><small>Example</small></footer>}
  </div>;
}

export function HeroComposer({ phrase, stream, hold, onDone }: { phrase: Phrase; stream: RefObject<StreamHandle>; hold: boolean; onDone: () => void }) {
  const still = prefersStillness();
  const [phase, setPhase] = useState<"typing" | "sent" | "reply">(still ? "reply" : "typing");
  const { shown, caughtUp } = useTypewriter(phrase.prompt, true);
  const send = useRef<HTMLSpanElement>(null);
  const [replied, setReplied] = useState(false);

  useEffect(() => {
    if (still || phase !== "typing" || !caughtUp) return;
    const press = window.setTimeout(() => {
      if (send.current) stream.current?.emit(phrase.prompt.split(/\s+/), send.current);
      setPhase("sent");
    }, 500);
    return () => window.clearTimeout(press);
  }, [caughtUp, phase, still, stream, phrase.prompt]);
  useEffect(() => {
    if (phase !== "sent") return;
    const timer = window.setTimeout(() => setPhase("reply"), 750);
    return () => window.clearTimeout(timer);
  }, [phase]);
  useEffect(() => {
    if (still || !replied || hold) return;
    const timer = window.setTimeout(onDone, 2600);
    return () => window.clearTimeout(timer);
  }, [replied, hold, still, onDone]);

  return <div className="lp-composer" role="img" aria-label={`Example. You ask: ${phrase.prompt}. Kortexa answers: ${phrase.reply}`}>
    <div className="lp-box" data-phase={phase} aria-hidden="true">
      <span className="lp-box-plus">+</span>
      <p className="lp-box-text">{phase === "typing" ? <>{shown}{!caughtUp && <i className="lp-caret" />}</> : <span className="lp-box-sent">{phrase.prompt}</span>}</p>
      <span ref={send} className="lp-box-send"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg></span>
    </div>
    <div className="lp-reply-slot" aria-hidden="true">
      {phase === "reply" && <Reply phrase={phrase} onFinished={() => setReplied(true)} />}
    </div>
  </div>;
}

/* ---------- Words that rise in one after another ---------- */
export function Words({ text, start = 0 }: { text: string; start?: number }) {
  return <>{text.split(" ").map((word, i, all) =>
    <span key={`${word}-${i}`}><span className="lp-w" style={{ "--i": i + start } as CSSProperties}>{word}</span>{i < all.length - 1 ? " " : ""}</span>)}</>;
}

/* ---------- Sections stream in with their own movement ---------- */
export type Variant = "rise" | "left" | "right" | "scale";
export function Reveal({ children, className = "", delay = 0, variant = "rise", tilt = false }: { children: ReactNode; className?: string; delay?: number; variant?: Variant; tilt?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined" || prefersStillness());
  useEffect(() => {
    if (seen || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setSeen(true); observer.disconnect(); } }, { rootMargin: "0px 0px -8% 0px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [seen]);
  const lean = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!tilt || event.pointerType !== "mouse" || prefersStillness()) return;
    const el = event.currentTarget, box = el.getBoundingClientRect();
    const px = (event.clientX - box.left) / box.width - .5, py = (event.clientY - box.top) / box.height - .5;
    el.dataset.tilt = "true"; el.style.setProperty("--rx", `${(-py * 9).toFixed(2)}deg`); el.style.setProperty("--ry", `${(px * 11).toFixed(2)}deg`);
  };
  const level = (event: React.PointerEvent<HTMLDivElement>) => {
    const el = event.currentTarget; delete el.dataset.tilt; el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg");
  };
  return <div ref={ref} className={`lp-reveal ${className}`} data-v={variant} data-in={seen || undefined} onPointerMove={tilt ? lean : undefined} onPointerLeave={tilt ? level : undefined} style={{ "--delay": `${delay}ms` } as CSSProperties}>{children}</div>;
}

/* ---------- Chapter rail and page progress ---------- */
export const chapters: [string, string][] = [["Ask", "lp-top"], ["Explore", "lp-features"], ["Route", "lp-how"], ["Trust", "lp-privacy"], ["Plans", "pricing"]];

export function useScrollFlow(rail: RefObject<HTMLElement>, bar: RefObject<HTMLElement>) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    let queued = 0;
    const measure = () => {
      queued = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, window.scrollY / max));
      if (bar.current) bar.current.style.transform = `scaleX(${p})`;
      rail.current?.style.setProperty("--p", String(p));
      let current = 0;
      chapters.forEach(([, id], i) => { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.4) current = i; });
      setActive(current);
    };
    const onScroll = () => { if (!queued) queued = requestAnimationFrame(measure); };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(queued); };
  }, [rail, bar]);
  return active;
}
