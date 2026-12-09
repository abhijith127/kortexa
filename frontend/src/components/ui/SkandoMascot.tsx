import { lazy, Suspense } from "react";
import "./skando.css";

const SkandoScene = lazy(() => import("./SkandoScene"));

export function Mascot({ state = "idle", intro }: {
  state?: "idle" | "thinking" | "success" | "listening";
  intro?: boolean;
}) {
  return <span className="glass-mascot skando-mascot" data-state={state} data-mascot="Skando" aria-hidden="true">
    <span className="skando-fallback" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}mascots/skando-still.png)` }} />
    <Suspense fallback={null}><SkandoScene state={state} intro={intro} /></Suspense>
  </span>;
}
