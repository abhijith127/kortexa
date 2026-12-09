import { useCallback, useRef } from "react";

const TILT_TARGETS = [
  ".welcome-title",
  ".starter-grid > button",
  ".agent-template-bar > button",
  ".bento-explore",
  ".bento-router-card",
  ".bento-hero",
  ".bento-analytics",
  ".bento-tool-preview",
  ".bento-recent-strip button",
  ".weekly-recap-card",
  ".proactive-nudge",
].join(",");

const FOCUSED_FIELD = "input, textarea, select, [contenteditable='true']";
const LOADING_SURFACE = ".glass-loading, .skeleton, .loading-skeleton, [aria-busy='true'], [data-loading='true']";

function reducedMotionEnabled(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.classList.contains("reduce-motion");
}

export function useTiltHover() {
  const rootRef = useRef<HTMLDivElement>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);

  const resetTarget = useCallback((target: HTMLElement) => {
    target.style.setProperty("--pointer-tilt-x", "0deg");
    target.style.setProperty("--pointer-tilt-y", "0deg");
    target.style.setProperty("--pointer-tilt-scale", "1");
  }, []);

  const reset = useCallback(() => {
    if (activeTargetRef.current) resetTarget(activeTargetRef.current);
    activeTargetRef.current = null;
  }, [resetTarget]);

  // Called by App's existing RAF-throttled mouse tracker, so this adds no
  // second mousemove listener and shares the cursor-glow pointer coordinates.
  const applyPointer = useCallback((x: number, y: number, eventTarget: EventTarget | null) => {
    if (reducedMotionEnabled() || !(eventTarget instanceof Element)) {
      reset();
      return;
    }

    const target = eventTarget.closest<HTMLElement>(TILT_TARGETS);
    const root = rootRef.current;
    const focusedField = document.activeElement;
    if (
      !target || !root?.contains(target) || target.matches(":disabled") ||
      target.closest(LOADING_SURFACE) ||
      (focusedField instanceof HTMLElement && target.contains(focusedField) && focusedField.matches(FOCUSED_FIELD))
    ) {
      reset();
      return;
    }

    const bounds = target.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) {
      reset();
      return;
    }

    if (activeTargetRef.current && activeTargetRef.current !== target) {
      resetTarget(activeTargetRef.current);
    }
    activeTargetRef.current = target;
    target.setAttribute("data-pointer-tilt", "");

    const horizontal = Math.max(-1, Math.min(1, (x - (bounds.left + bounds.width / 2)) / (bounds.width / 2)));
    const vertical = Math.max(-1, Math.min(1, (y - (bounds.top + bounds.height / 2)) / (bounds.height / 2)));
    target.style.setProperty("--pointer-tilt-x", `${-vertical * 7}deg`);
    target.style.setProperty("--pointer-tilt-y", `${horizontal * 7}deg`);
    target.style.setProperty("--pointer-tilt-scale", target.matches(".welcome-title") ? "1" : "1.015");
  }, [reset, resetTarget]);

  return { rootRef, applyPointer, reset };
}
