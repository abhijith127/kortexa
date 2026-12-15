import { lazy, Suspense, useSyncExternalStore } from "react";
import "./skando.css";

const SkandoScene = lazy(() => import("./SkandoScene"));

/** "human" (default): the photoreal Skando. "toy": the original rigged 3D figure. */
export type MascotLook = "human" | "toy";
export const mascotLookKey = "kortexa-mascot-look";
export function readMascotLook(): MascotLook {
  try { return localStorage.getItem(mascotLookKey) === "toy" ? "toy" : "human"; } catch { return "human"; }
}

const lookEvent = "kortexa-mascot-look";
export function setMascotLook(look: MascotLook) {
  try { localStorage.setItem(mascotLookKey, look); } catch { /* private mode */ }
  window.dispatchEvent(new Event(lookEvent));
}
export function useMascotLook() {
  return useSyncExternalStore(notify => {
    window.addEventListener(lookEvent, notify);
    window.addEventListener("storage", notify);
    return () => { window.removeEventListener(lookEvent, notify); window.removeEventListener("storage", notify); };
  }, readMascotLook, () => "human" as MascotLook);
}

export function Mascot({ state = "idle", intro, look: forced }: {
  state?: "idle" | "thinking" | "success" | "listening";
  intro?: boolean;
  look?: MascotLook;
}) {
  const stored = useMascotLook();
  const look = forced ?? stored;
  if (look === "human") return <span className="glass-mascot skando-mascot skando-human" data-state={state} data-mascot="Skando" aria-hidden="true">
    <span className="skando-human-shadow" />
    <img className="skando-human-figure" src={`${import.meta.env.BASE_URL}mascots/skando-human.png`} alt="" draggable={false} decoding="async" />
    <span className="skando-human-aura" />
  </span>;
  return <span className="glass-mascot skando-mascot" data-state={state} data-mascot="Skando" aria-hidden="true">
    <span className="skando-fallback" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}mascots/skando-still.png)` }} />
    <Suspense fallback={null}><SkandoScene state={state} intro={intro} /></Suspense>
  </span>;
}
