import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "./pulse-cursor.css";

type CursorMode = "interactive" | "code" | "input" | "canvas";
const targetSelector = "[data-cursor]:not([data-cursor=canvas]),button,a[href],input,textarea,select,[role=option]";
const skillEvent = "kortexa-zero-token";

export function pulseZeroToken() {
  window.dispatchEvent(new Event(skillEvent));
}

export function KortexaPulseCursor({ telemetry, studio = false }: { telemetry?: string; studio?: boolean }) {
  const cursorRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const skillRef = useRef<HTMLSpanElement>(null);
  const costRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const scope = document.body;
    const cursor = cursorRef.current;
    const lens = lensRef.current;
    const ring = ringRef.current;
    const skill = skillRef.current;
    const cost = costRef.current;
    if (!cursor || !lens || !ring || !skill || !cost) return;
    let costLabel = "";

    const capability = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    let visible = false;
    let x = 0, y = 0, pointerX = 0, pointerY = 0;
    let stretch = 0, velocity = 0, angle = 0, lastMove = 0;
    let mode: CursorMode = "canvas";
    let interactive: Element | null = null;
    let pointerTarget: Element | null = null;
    let bounds: DOMRect | undefined;
    let geometryDirty = false;
    let ripple: Animation | undefined;
    let pulse: Animation | undefined;

    function enabled() {
      return capability.matches && !document.documentElement.classList.contains("reduce-motion");
    }

    function hide() {
      cancelAnimationFrame(frame);
      frame = 0;
      lastMove = 0;
      velocity = stretch = 0;
      visible = false;
      interactive = null;
      bounds = undefined;
      ripple?.cancel();
      pulse?.cancel();
      cursor!.removeAttribute("data-visible");
      scope.removeAttribute("data-pulse-active");
    }

    function setTarget(element: Element | null, force = false) {
      const target = element?.closest<HTMLElement>(targetSelector);
      mode = (target?.dataset.cursor ?? (target?.matches("textarea,input:not([type=file],[type=range])") ? "input" : target ? "interactive" : "canvas")) as CursorMode;
      const next = mode === "interactive" ? target ?? null : null;
      if (force || next !== interactive) {
        interactive = next;
        bounds = next?.getBoundingClientRect();
        cursor!.style.setProperty("--pulse-width", bounds ? `${bounds.width + 6}px` : "");
        cursor!.style.setProperty("--pulse-height", bounds ? `${bounds.height + 6}px` : "");
        cursor!.style.setProperty("--pulse-radius", next ? getComputedStyle(next).borderRadius : "");
        if (bounds) {
          x = bounds.left + bounds.width / 2;
          y = bounds.top + bounds.height / 2;
        }
      }
      cursor!.dataset.mode = mode;
      // Smart cost preview: anything marked data-cost shows what it will spend before the click.
      const nextCost = element?.closest<HTMLElement>("[data-cost]")?.dataset.cost ?? "";
      if (nextCost !== costLabel) {
        costLabel = nextCost;
        cost!.textContent = nextCost;
        cursor!.toggleAttribute("data-cost", Boolean(nextCost));
        cursor!.toggleAttribute("data-free", /^0\s*t/i.test(nextCost));
      }
    }

    function draw() {
      if (geometryDirty) {
        geometryDirty = false;
        const element = document.elementFromPoint(pointerX, pointerY);
        if (!element || element instanceof HTMLIFrameElement) { hide(); return; }
        pointerTarget = element;
        setTarget(pointerTarget, true);
      } else setTarget(pointerTarget);
      const targetX = bounds ? bounds.left + bounds.width / 2 : pointerX;
      const targetY = bounds ? bounds.top + bounds.height / 2 : pointerY;
      x += (targetX - x) * .48;
      y += (targetY - y) * .48;
      stretch += ((mode === "code" ? 0 : velocity) - stretch) * .38;
      velocity *= .65;
      cursor!.style.transform = `translate3d(${x}px,${y}px,0)`;
      cursor!.style.setProperty("--pulse-stretch", stretch.toFixed(3));
      cursor!.style.setProperty("--pulse-angle", `${angle}rad`);
      const active = stretch > .008 || velocity > .01;
      cursor!.toggleAttribute("data-stretching", active);
      frame = active || Math.abs(targetX - x) + Math.abs(targetY - y) > .25 ? requestAnimationFrame(draw) : 0;
    }

    function move(event: PointerEvent) {
      if (event.target instanceof HTMLIFrameElement || !enabled() || event.pointerType !== "mouse") return hide();
      pointerTarget = event.target instanceof Element ? event.target : null;
      const dx = event.clientX - pointerX, dy = event.clientY - pointerY;
      const distance = Math.hypot(dx, dy);
      if (distance > 1 && lastMove) {
        angle = Math.atan2(dy, dx);
        velocity = Math.min(bounds ? .13 : .48, distance / Math.max(8, event.timeStamp - lastMove) * .14);
      }
      lastMove = event.timeStamp;
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!visible) {
        visible = true;
        if (!bounds) { x = pointerX; y = pointerY; }
        cursor!.dataset.visible = "";
        scope.setAttribute("data-pulse-active", "");
      }
      if (!frame) frame = requestAnimationFrame(draw);
    }

    function pointerDown(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !enabled()) return hide();
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      if (mode !== "interactive" || !interactive?.contains(event.target)) return;
      ripple?.cancel();
      ripple = ring!.animate([{ transform: "translate3d(-50%,-50%,0) scale(1)", opacity: .8 }, { transform: "translate3d(-50%,-50%,0) scale(1.045)", opacity: 0 }], { duration: 240, easing: "ease-out" });
    }

    function zeroToken() {
      if (!enabled()) return;
      pulse?.cancel();
      pulse = skill!.animate([{ transform: "translate3d(-50%,-50%,0) scale(1)", opacity: studio ? .85 : .6 }, { transform: "translate3d(-50%,-50%,0) scale(1.08)", opacity: 0 }], { duration: 270, easing: "ease-out" });
    }

    // Modal <dialog>s render in the browser's top layer, above any z-index. Keep the cursor
    // there too (as a manual popover) and re-promote it whenever a dialog opens, so it never
    // disappears behind the upgrade dialog, the hub or the intro.
    const topLayer = typeof cursor.showPopover === "function";
    if (topLayer) cursor.popover = "manual";
    function promote() {
      if (!topLayer || !cursor!.isConnected) return;
      try { if (cursor!.matches(":popover-open")) cursor!.hidePopover(); cursor!.showPopover(); } catch { /* not yet connected */ }
    }
    promote();
    const dialogObserver = new MutationObserver(records => {
      if (records.some(record => record.target instanceof HTMLDialogElement)) requestAnimationFrame(promote);
    });
    dialogObserver.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    const motionObserver = new MutationObserver(() => { if (!enabled()) hide(); });
    motionObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    scope.addEventListener("pointermove", move, { passive: true });
    scope.addEventListener("pointerdown", pointerDown, { passive: true, capture: true });
    scope.addEventListener("pointerleave", hide);
    scope.addEventListener("pointercancel", hide);
    window.addEventListener("blur", hide);
    function updateGeometry() {
      if (!visible) return;
      geometryDirty = true;
      if (!frame) frame = requestAnimationFrame(draw);
    }
    window.addEventListener("scroll", updateGeometry, { capture: true, passive: true });
    window.addEventListener("resize", updateGeometry, { passive: true });
    window.addEventListener(skillEvent, zeroToken);
    capability.addEventListener("change", hide);

    return () => {
      hide();
      dialogObserver.disconnect();
      if (topLayer && cursor.matches(":popover-open")) cursor.hidePopover();
      motionObserver.disconnect();
      scope.removeEventListener("pointermove", move);
      scope.removeEventListener("pointerdown", pointerDown, true);
      scope.removeEventListener("pointerleave", hide);
      scope.removeEventListener("pointercancel", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("scroll", updateGeometry, true);
      window.removeEventListener("resize", updateGeometry);
      window.removeEventListener(skillEvent, zeroToken);
      capability.removeEventListener("change", hide);
    };
  }, [studio]);

  return createPortal(<div ref={cursorRef} className="forge-pulse" aria-hidden="true" data-precision={studio || undefined}>
    <span ref={lensRef} className="forge-pulse-shape" />
    <span ref={ringRef} className="pulse-click" />
    <span ref={skillRef} className="pulse-skill" />
    <span ref={costRef} className="pulse-cost" />
    {telemetry && <span className="pulse-orbit" />}
  </div>, document.body);
}
