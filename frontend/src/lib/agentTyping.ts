import { useEffect, useState } from "react";

/**
 * The prompt box "types" example prompts by itself, like an agent at work:
 * types one idea, holds it, deletes it, moves to the next. Stops when `active` is false.
 * Returns the visible text and the full idea (so Tab can accept it).
 */
export function useAgentTyping(ideas: string[], active: boolean) {
  const [state, setState] = useState({ index: 0, shown: "" });

  useEffect(() => {
    if (!active || !ideas.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setState(current => ({ ...current, shown: ideas[current.index % ideas.length] }));
      const swap = window.setInterval(() => setState(current => {
        const index = (current.index + 1) % ideas.length;
        return { index, shown: ideas[index] };
      }), 3600);
      return () => window.clearInterval(swap);
    }
    let index = state.index % ideas.length, count = state.shown.length, deleting = false, timer = 0;
    const step = () => {
      const idea = ideas[index];
      if (!deleting) {
        count += 1;
        if (count >= idea.length) { count = idea.length; deleting = true; setState({ index, shown: idea }); timer = window.setTimeout(step, 1700); return; }
        setState({ index, shown: idea.slice(0, count) });
        timer = window.setTimeout(step, 38 + Math.random() * 46); // uneven, like real keys
        return;
      }
      count -= 2;
      if (count <= 0) { deleting = false; count = 0; index = (index + 1) % ideas.length; setState({ index, shown: "" }); timer = window.setTimeout(step, 380); return; }
      setState({ index, shown: idea.slice(0, count) });
      timer = window.setTimeout(step, 16);
    };
    timer = window.setTimeout(step, 500);
    return () => window.clearTimeout(timer);
    // The loop owns its own position; it restarts only when switched on or when the ideas change.
  }, [active, ideas]);

  return { shown: state.shown, idea: ideas[state.index % Math.max(1, ideas.length)] ?? "" };
}

/** Types a status line out letter by letter (for the thinking state). */
export function useTypedText(text: string, speed = 22) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(0);
    if (!text) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setCount(text.length); return; }
    const timer = window.setInterval(() => setCount(value => {
      if (value >= text.length) { window.clearInterval(timer); return value; }
      return value + 1;
    }), speed);
    return () => window.clearInterval(timer);
  }, [text, speed]);
  return text.slice(0, count);
}

/** Flies a label from a button into the prompt box along an arc (principle 7: moving in arcs). */
export function flyToComposer(from: HTMLElement | null, label: string) {
  const target = document.querySelector<HTMLElement>(".composer-dock .prompt-composer .prompt-input");
  if (!from || !target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const a = from.getBoundingClientRect(), b = target.getBoundingClientRect();
  const ghost = document.createElement("span");
  ghost.className = "kx-fly-ghost";
  ghost.textContent = label;
  ghost.style.left = `${a.left + a.width / 2}px`;
  ghost.style.top = `${a.top + a.height / 2}px`;
  document.body.appendChild(ghost);
  const dx = b.left + 24 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const lift = Math.min(-60, dy * 0.6 - 40);
  ghost.animate([
    { transform: "translate(-50%,-50%) scale(1)", opacity: 1 },
    { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${lift}px)) scale(1.06)`, opacity: 1, offset: 0.45 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.7)`, opacity: 0 },
  ], { duration: 420, easing: "cubic-bezier(.3,.7,.2,1)" }).finished.finally(() => ghost.remove());
}

/** "Your usual": counts how often each tool is used on this device (principle 20: frequency of use). */
const usageKey = "kortexa-tool-usage";
export function countToolUse(id: string) {
  try {
    const counts: Record<string, number> = JSON.parse(localStorage.getItem(usageKey) || "{}");
    counts[id] = (counts[id] ?? 0) + 1;
    localStorage.setItem(usageKey, JSON.stringify(counts));
  } catch { /* Counting is a nicety; private mode can skip it. */ }
}
export function toolUsage(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(usageKey) || "{}"); } catch { return {}; }
}
