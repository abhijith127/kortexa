import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Select text inside an answer → a small bar offers Explain, Flashcards and Ask.
 * "Ask about this" only prefills the composer, so the user stays in control.
 */
type Spot = { text: string; x: number; y: number; below: boolean };

const scopeSelector = ".chat-thread .assistant-message";
const maxChars = 1200;

export function SelectionAsk({ onAsk }: { onAsk: (prompt: string) => void }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    const read = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const selection = window.getSelection();
        const text = selection?.toString().replace(/\s+/g, " ").trim() ?? "";
        if (!selection || selection.isCollapsed || text.length < 3 || text.length > maxChars) return setSpot(null);
        const anchor = selection.anchorNode instanceof Element ? selection.anchorNode : selection.anchorNode?.parentElement;
        if (!anchor?.closest(scopeSelector)) return setSpot(null);
        const rect = selection.getRangeAt(0).getBoundingClientRect();
        if ((!rect.width && !rect.height) || rect.bottom < 0 || rect.top > window.innerHeight) return setSpot(null);
        const below = rect.top < 110; // too close to the top bar: show under the selection
        setSpot({ text, x: Math.min(Math.max(rect.left + rect.width / 2, 150), window.innerWidth - 150), y: below ? rect.bottom + 10 : rect.top - 10, below });
      }, 120);
    };
    const pointerDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) setSpot(null);
    };
    const close = () => setSpot(null);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setSpot(null); };
    document.addEventListener("selectionchange", read);
    document.addEventListener("pointerdown", pointerDown, true);
    window.addEventListener("scroll", close, { capture: true, passive: true });
    window.addEventListener("keydown", key);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", read);
      document.removeEventListener("pointerdown", pointerDown, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", key);
    };
  }, []);

  if (!spot) return null;
  const quote = `“${spot.text}”`;
  const run = (prompt: string) => { setSpot(null); window.getSelection()?.removeAllRanges(); onAsk(prompt); };
  return createPortal(
    <div ref={barRef} className="selection-ask" data-below={spot.below || undefined} role="toolbar" aria-label="Ask about the selected text" style={{ left: spot.x, top: spot.y }}>
      <button type="button" data-cost="≈ 400t" onClick={() => run(`Explain this simply, with one example: ${quote}`)}>Explain</button>
      <button type="button" data-cost="≈ 500t" onClick={() => run(`Make 5 flashcards (question → answer) from: ${quote}`)}>Flashcards</button>
      <button type="button" onClick={() => {
        setSpot(null);
        window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: `About ${quote}: ` }));
      }}>Ask about this</button>
    </div>,
    document.body,
  );
}
