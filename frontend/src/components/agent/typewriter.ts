import { useCallback, useEffect, useRef, useState } from "react";
import { prefersStillness } from "../ui/glassMotion";

/** Next word boundary after `from`: skips spaces, then runs to the end of the word. */
function nextWordEnd(text: string, from: number): number {
  let index = from;
  while (index < text.length && /\s/.test(text[index])) index++;
  while (index < text.length && !/\s/.test(text[index])) index++;
  return index;
}

/**
 * Reveals `target` one word at a time. The target may keep growing (a streamed
 * answer): the reveal follows it, speeding up a little when it falls behind.
 * Pass `enabled=false` to show everything at once.
 */
export function useTypewriter(target: string, enabled: boolean) {
  const [length, setLength] = useState(() => enabled && !prefersStillness() ? 0 : target.length);
  const shown = useRef(length);
  const skipped = useRef(false);
  const targetRef = useRef(target);
  targetRef.current = target;

  const show = useCallback((next: number) => { shown.current = next; setLength(next); }, []);
  const skip = useCallback(() => { skipped.current = true; show(targetRef.current.length); }, [show]);

  useEffect(() => {
    if (!enabled || skipped.current || prefersStillness()) { show(target.length); return; }
    if (shown.current >= target.length) return;
    let frame = 0;
    let last = performance.now();
    let owed = 0;
    const tick = (now: number) => {
      const text = targetRef.current;
      owed += Math.min(now - last, 100) / 1000 * Math.max(16, (text.length - shown.current) / 5.5 / 3);
      last = now;
      let next = shown.current;
      while (owed >= 1 && next < text.length) { next = nextWordEnd(text, next); owed -= 1; }
      if (next !== shown.current) show(next);
      if (next < text.length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, enabled, show]);

  return { shown: target.slice(0, length), caughtUp: length >= target.length, skip };
}
