import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { GhostButton } from "./Glass";
import { INTRO_SECONDS, REVEAL_SECONDS, smooth } from "./skandoIntroTimeline";
import { playIntroScore } from "./skandoIntroScore";
import "./skando-cinematic.css";

const Camera = lazy(() => import("./SkandoCinematicScene"));
const features = [
  { kicker: "Ask", title: "Ask anything", detail: "Clear answers, picked to fit the task", lines: ["Explain a concept", "Solve maths · 0 tokens", "Research with sources"] },
  { kicker: "Today", title: "Your day, at a glance", detail: "What matters before you even ask", lines: ["Next exam", "Attendance above 75%", "Flashcards due"] },
  { kicker: "Create", title: "Make it real", detail: "From a sentence to a finished file", lines: ["Decks and docs", "Images", "Explainer videos with voiceover"] },
  { kicker: "Studio · laptop", title: "Build with Forge", detail: "Plan, build, review, preview", lines: ["Plans the files", "Shows every change", "Live preview"] },
  { kicker: "Everywhere", title: "Yours on every device", detail: "Free to start · Pro and Max when you need more", lines: ["Chats synced", "Settings follow you", "Your plan, your tokens"] },
];

export default function SkandoCinematic({ still, leaving, onEnd }: { still: boolean; leaving: boolean; onEnd: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const clock = useRef(0);
  const started = useRef(false);
  const audio = useRef<AudioContext>();
  const stopScore = useRef<() => void>();
  const [sound, setSound] = useState(false);
  const [feature, setFeature] = useState(0);
  const featureRef = useRef(0);

  function silence() {
    stopScore.current?.();
    stopScore.current = undefined;
    const context = audio.current;
    audio.current = undefined;
    if (context) void context.close().catch(() => undefined);
  }

  async function toggleSound() {
    if (sound) { silence(); setSound(false); return; }
    if (audio.current) return;
    try {
      const context = new AudioContext();
      audio.current = context;
      await context.resume();
      if (audio.current !== context) return;
      if (started.current && !stopScore.current) stopScore.current = playIntroScore(context, clock.current);
      setSound(true);
    } catch { silence(); setSound(false); }
  }

  useEffect(() => silence, []);
  useEffect(() => {
    if (still || (leaving && clock.current < INTRO_SECONDS - .31)) { silence(); setSound(false); }
  }, [leaving, still]);

  useEffect(() => {
    if (leaving) return;
    if (still) {
      const timer = window.setTimeout(onEnd, 1000);
      return () => window.clearTimeout(timer);
    }
    const element = root.current;
    if (!element) return;
    const mounted = performance.now();
    let frame = 0;
    let start: number | undefined;
    let hit = false;
    function tick(now: number) {
      if (!element) return;
      if (start === undefined) {
        if (element.querySelector("[data-ready]") || now - mounted >= 1200) {
          start = now;
          started.current = true;
          if (audio.current?.state === "running" && !stopScore.current) stopScore.current = playIntroScore(audio.current, 0);
        }
        else { frame = requestAnimationFrame(tick); return; }
      }
      const t = clock.current = Math.min(INTRO_SECONDS, (now - start) / 1000);
      const shot = t < 4 ? "stillness" : t < 8 ? "elevation" : t < 10 ? "descent" : t < 16 ? "montage" : "return";
      if (element.dataset.shot !== shot) element.dataset.shot = shot;
      if (!hit && t >= REVEAL_SECONDS) {
        hit = true;
        element.dataset.revealed = "true";
        window.dispatchEvent(new Event("kortexa:hero-reveal"));
      }
      const position = Math.max(0, (t - 10) / 1.2);
      const step = Math.floor(position);
      const track = Math.min(features.length - 1, step + smooth((position - step - .23) / .77));
      const index = Math.round(track);
      if (featureRef.current !== index) { featureRef.current = index; setFeature(index); }
      element.style.setProperty("--montage-track", String(track));
      element.style.setProperty("--montage-blur", `${Math.sin(Math.PI * smooth((position - step - .23) / .77)) * 2.6}px`);
      const dive = t >= 8 && t < 10 ? smooth((t - 8) / 2) : 0;
      element.style.setProperty("--dive", String(dive));
      element.style.setProperty("--return-fade", String(smooth((t - 17.25) / .45)));
      if (t >= INTRO_SECONDS - .3) onEnd();
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [leaving, still, onEnd]);

  return <div ref={root} className="skando-cinematic" data-still={still || undefined} data-shot={still ? "return" : "stillness"}>
    <div className="skando-cinema-stage" aria-hidden="true">
      <div className="skando-cinema-static" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}mascots/skando-still.png)` }} />
      <Suspense fallback={null}><Camera clock={clock} still={still} /></Suspense>
      <div className="skando-cinema-rim" />
    </div>
    {!still && <>
      <div className="skando-montage" aria-label="Kortexa workspace preview">
        <div className="skando-montage-track">
          {features.map(({ kicker, title, detail, lines }, index) => <article key={title} className="skando-feature" data-active={feature === index} aria-hidden={feature !== index}>
            <span className="skando-feature-kicker">{kicker}</span>
            <h2>{title}</h2><p>{detail}</p>
            <ul>{lines.map((line, lineIndex) => <li key={line} style={{ animationDelay: `calc(${lineIndex} * var(--stagger-step))` }}>{line}</li>)}</ul>
          </article>)}
        </div>
      </div>
      {!leaving && <GhostButton className="skando-cinema-sound" onClick={() => void toggleSound()} aria-pressed={sound}>
        {sound ? "Mute score" : "Play score"}
      </GhostButton>}
    </>}
  </div>;
}
