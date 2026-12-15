import { transitionGlass } from "../components/ui/glassMotion";
import { kortiEvent } from "../components/ui/kortiEvents";
import { useEffect, useState } from "react";
import { AuthScreen } from "../components/AuthScreen";
import { GlassCard, GhostButton, SegmentedControl, TransitionContent } from "../components/ui/Glass";
import { BootSequence } from "../components/ui/KortexaOsBootTransition";
import "./login.css";
import { PricingSection } from "../billing/Pricing";

const chapters = [
  { value: "brand", label: "Overview" },
  { value: "toolkit", label: "Free tools" },
  { value: "slicer", label: "Code fixes" },
  { value: "layouts", label: "Workspace" },
] as const;

function LoginShowcase() {
  const [beat, setBeat] = useState<typeof chapters[number]["value"]>("brand");
  useEffect(() => { kortiEvent("beat", beat); }, [beat]);
  const [mode, setMode] = useState<"chat" | "studio">("chat");
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);
  const [motion, setMotion] = useState(false);

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: no-preference) and (min-width: 700px)");
    const update = () => setMotion(query.matches && !document.documentElement.classList.contains("reduce-motion"));
    const visibility = () => setVisible(!document.hidden);
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    query.addEventListener("change", update);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    if (!motion || paused || focused || !visible) return;
    const timeout = window.setTimeout(() => setBeat(chapters[(chapters.findIndex(item => item.value === beat) + 1) % chapters.length].value), 4200);
    return () => window.clearTimeout(timeout);
  }, [beat, motion, paused, focused, visible]);

  return <div className="login-showcase" data-paused={paused || focused || !motion || !visible || undefined}
    onFocus={event => setFocused(!event.target.classList.contains("login-reel-play"))} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div className="login-story-controls">
      <SegmentedControl label="Kortexa showcase" value={beat} options={chapters} onChange={next => transitionGlass(() => setBeat(next))} size="sm" />
      {motion && <GhostButton className="login-reel-play" onClick={() => setPaused(value => !value)}>{paused ? "Play reel" : "Pause reel"}</GhostButton>}
    </div>
    <TransitionContent value={beat}>
      <GlassCard className="login-bento" aria-label={chapters.find(item => item.value === beat)?.label}>
      {beat === "brand" && <BootSequence size="preview" duration={900} />}
      {beat === "toolkit" && <div className="login-bento-grid">
        <GlassCard as="div" className="login-mini-card"><span className="login-attendance-arc" aria-hidden="true" /><strong>Attendance</strong><span>82% · target 75%</span></GlassCard>
        <GlassCard as="div" className="login-mini-card"><div className="login-gpa" aria-hidden="true"><span>8.12<br />8.35<br />8.64</span></div><strong>CGPA</strong><span className="login-sr-only">8.64</span></GlassCard>
        <GlassCard as="div" className="login-mini-card"><strong>Study cards</strong><code>DEF | RULE | EX</code><span>0t toolkit</span></GlassCard>
      </div>}
      {beat === "slicer" && <div className="login-route">
        <span>Prompt</span><i aria-hidden="true" /><span><code>KORTEXA.md</code><br />AST symbols</span><i aria-hidden="true" /><span><b>− SEARCH</b><br /><em>+ REPLACE</em></span>
      </div>}
      {beat === "layouts" && <div className="login-layout-beat">
        <SegmentedControl label="Preview workspace layout" value={mode} onChange={setMode} size="sm" options={[{ value: "chat", label: "Chat" }, { value: "studio", label: "Studio" }]} />
        <div key={mode} className="login-layout-wireframe" data-mode={mode} aria-label={mode === "chat" ? "Chat thread and composer" : "Studio files, editor, and agent pipeline"}>
          <span /><span /><span />
        </div>
      </div>}
      </GlassCard>
    </TransitionContent>
  </div>;
}

export default function Login({ initialError }: { initialError?: string }) {
  return <>
    <AuthScreen initialError={initialError} showcase={<LoginShowcase />} />
    <PricingSection />
  </>;
}
