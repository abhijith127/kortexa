import { useRef, type ReactNode } from "react";
import { prefersStillness } from "../ui/glassMotion";

/** A soft pool of light behind the content that follows the mouse. No glass, no blur on the text. */
export function CursorLight({ children, className = "" }: { children: ReactNode; className?: string }) {
  const glow = useRef<HTMLSpanElement>(null);
  return <div className={`cursor-light ${className}`}
    onPointerMove={event => {
      if (event.pointerType !== "mouse" || !glow.current || prefersStillness()) return;
      const rect = event.currentTarget.getBoundingClientRect();
      glow.current.style.transform = `translate3d(${event.clientX - rect.left}px, ${event.clientY - rect.top}px, 0) translate(-50%, -50%)`;
      glow.current.dataset.on = "true";
    }}
    onPointerLeave={() => { if (glow.current) delete glow.current.dataset.on; }}>
    <span ref={glow} className="cursor-light-glow" aria-hidden="true" />
    {children}
  </div>;
}
