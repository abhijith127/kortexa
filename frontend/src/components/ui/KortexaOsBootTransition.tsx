import SkandoCinematic from "./SkandoCinematic";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { GlassPanel, GhostButton } from "./Glass";
import { prefersStillness } from "./glassMotion";
import { Mascot } from "./KortiCompanion";

export const oauthPortalKey = "kortexa-oauth-portal";
export const introSessionKey = "kortexa-os-intro-seen";

const bootLines = ["DecisionGate", "Edge API handshake", "Agent memory sync"];

export function BootSequence({ onClose, size = "fullscreen", duration = 2200 }: {
  onClose?: () => void;
  size?: "fullscreen" | "preview";
  duration?: number;
}) {
  const preview = size === "preview";
  const close = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [leaving, setLeaving] = useState(false);
  const end = useCallback(() => setLeaving(true), []);
  const [still, setStill] = useState(() => prefersStillness() || matchMedia("(forced-colors: active)").matches);

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const contrast = matchMedia("(forced-colors: active)");
    const update = () => setStill(prefersStillness() || matchMedia("(forced-colors: active)").matches);
    media.addEventListener("change", update);
    contrast.addEventListener("change", update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => { media.removeEventListener("change", update); contrast.removeEventListener("change", update); observer.disconnect(); };
  }, []);

  useEffect(() => {
    if (preview) return;
    const previous = document.activeElement;
    close.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") setLeaving(true);
      else {
        const sound = close.current?.parentElement?.querySelector<HTMLButtonElement>(".skando-cinema-sound");
        if (sound && document.activeElement === close.current) sound.focus();
        else close.current?.focus();
      }
    }
    document.addEventListener("keydown", handleKey, true);
    return () => {
      document.removeEventListener("keydown", handleKey, true);
      if (previous instanceof HTMLElement) requestAnimationFrame(() => previous.isConnected && previous.focus());
    };
  }, [preview]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => onClose?.(), still ? 90 : 300);
    return () => window.clearTimeout(timer);
  }, [leaving, onClose, still]);

  const sequence = <GlassPanel className="glass-boot-panel" aria-labelledby={id}>
    <div className="glass-boot-heading">
      <span className="glass-boot-diamond" aria-hidden="true" />
      <h2 id={id}>Kortexa OS</h2>
      <span className="glass-boot-mascot korti"><Mascot state="thinking" intro={!preview} /></span>
    </div>
    <p className="glass-boot-location"><code>kortexa://boot</code> Kernel &amp; Agent Boot Sequence</p>
    <ul>{bootLines.map((line, index) => <li key={line} style={{ "--motion-index": index } as CSSProperties}>
      <span>[OK]</span> {line}
    </li>)}</ul>
  </GlassPanel>;

  if (preview) return <div className="glass-boot-preview" data-still={still || undefined}
    style={{ "--boot-reveal": `${Math.min(duration / 4, 300)}ms` } as CSSProperties}>{sequence}</div>;
  return createPortal(<div className="glass-boot-overlay" role="dialog" aria-modal="true" aria-label="Skando Awakens"
    data-still={still || undefined} data-leaving={leaving || undefined}>
    <GhostButton ref={close} className="glass-boot-skip" onClick={() => setLeaving(true)}>Skip intro</GhostButton>
    <SkandoCinematic still={still} leaving={leaving} onEnd={end} />
  </div>, document.body);
}
