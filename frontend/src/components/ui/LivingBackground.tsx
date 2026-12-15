import { useEffect, useRef, useState } from "react";
import { connectBackgroundPointer } from "./livingBackgroundPointer";
import "./living-background.css";
import { AuroraCanvas } from "./AuroraCanvas";

type Scene = "loading" | "landing" | "student" | "family" | "studio";

export function LivingBackground({ scene, thinking = false }: { scene: Scene; thinking?: boolean }) {
  const [hidden, setHidden] = useState(() => document.hidden);
  const field = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const ripples = useRef<HTMLDivElement>(null);
  const previousScene = useRef(scene);

  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    update();
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (field.current && cursor.current && ripples.current) {
      return connectBackgroundPointer(field.current, cursor.current, ripples.current);
    }
  }, []);

  useEffect(() => {
    let ripple: Animation | undefined;
    const pulse = () => {
      if (document.hidden || matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)").matches ||
        document.documentElement.classList.contains("reduce-motion") ||
        document.documentElement.dataset.theme === "contrast") return;
      ripple?.cancel();
      ripple = field.current?.animate([
        { transform: "scale(1)", opacity: 1 },
        { transform: "scale(1.08)", opacity: .93 },
        { transform: "scale(1)", opacity: .93 },
      ], { duration: 900, easing: "ease-out" });
    };
    window.addEventListener("kortexa:hero-reveal", pulse);
    return () => { ripple?.cancel(); window.removeEventListener("kortexa:hero-reveal", pulse); };
  }, []);

  useEffect(() => {
    const previous = previousScene.current;
    previousScene.current = scene;
    if (scene === previous || previous === "loading" || scene === "loading" || document.hidden) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const forced = matchMedia("(forced-colors: active)");
    const canAnimate = () => !reduced.matches && !forced.matches &&
      !document.documentElement.classList.contains("reduce-motion") &&
      document.documentElement.dataset.theme !== "contrast";
    if (!canAnimate()) return;

    const flare = field.current?.animate?.([
      { opacity: .93 },
      { opacity: 1, offset: .32 },
      { opacity: .93 },
    ], { duration: 400, easing: "ease-in-out" });
    if (!flare) return;

    const sync = () => {
      if (!canAnimate()) flare.cancel();
      else if (document.hidden && flare.playState === "running") flare.pause();
      else if (!document.hidden && flare.playState === "paused") flare.play();
    };
    const rootPreferences = new MutationObserver(sync);
    rootPreferences.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    forced.addEventListener("change", sync);

    function stopWatching() {
      rootPreferences.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      forced.removeEventListener("change", sync);
    }
    void flare.finished.then(stopWatching, stopWatching);
    return () => {
      flare.cancel();
      stopWatching();
    };
  }, [scene]);

  return <div className="living-background" aria-hidden="true" data-paused={hidden || undefined}
    data-thinking={thinking || undefined}>
    <AuroraCanvas scene={scene} thinking={thinking} />
    <div ref={field} className="living-background__field">
      <div className="living-background__glow living-background__glow--violet" />
      <div className="living-background__glow living-background__glow--blue" />
      <div className="living-background__glow living-background__glow--lilac" />
      <div className="living-background__glow living-background__glow--mist" />
    </div>
    <div ref={cursor} className="living-background__cursor" />
    <div ref={ripples} className="living-background__ripples" />
  </div>;
}
