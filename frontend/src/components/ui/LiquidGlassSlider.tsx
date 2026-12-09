import { useRef, useState } from "react";
import "./liquid-controls.css";

type Option<T> = { value: T; label: string };
const booleanOptions = [{ value: false, label: "Off" }, { value: true, label: "On" }];

export function SegmentedControl<T extends string | boolean>({ options, value, onChange, onCommit = onChange, label, disabled, size = "md" }: {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  onCommit?: (value: T) => void;
  label: string;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  const selected = Math.max(0, options.findIndex(option => option.value === value));
  const drag = useRef<number | null>(null);
  const skipClick = useRef(false);
  const [preview, setPreview] = useState<number>();
  function optionAt(track: HTMLElement, x: number) {
    const bounds = track.getBoundingClientRect();
    return Math.min(options.length - 1, Math.max(0, Math.floor((x - bounds.left) / bounds.width * options.length)));
  }
  return <div className="liquid-slider" data-size={size} data-dragging={preview !== undefined || undefined} role="radiogroup" aria-label={label} data-cursor="interactive"
    style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    onPointerDown={event => {
      if (disabled || event.button !== 0) return;
      drag.current = event.clientX;
      skipClick.current = false;
    }}
    onPointerMove={event => {
      if (drag.current === null || Math.abs(event.clientX - drag.current) <= 6 && preview === undefined) return;
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
      setPreview(optionAt(event.currentTarget, event.clientX));
    }}
    onPointerLeave={() => { if (preview === undefined) drag.current = null; }}
    onPointerCancel={() => { drag.current = null; setPreview(undefined); }}
    onPointerUp={event => {
      if (drag.current === null) return;
      const moved = preview !== undefined || Math.abs(event.clientX - drag.current) > 6;
      drag.current = null;
      setPreview(undefined);
      if (!moved) return;
      skipClick.current = true;
      onCommit(options[optionAt(event.currentTarget, event.clientX)].value);
    }}
    onClickCapture={event => {
      if (skipClick.current && event.detail > 0) { event.stopPropagation(); skipClick.current = false; }
    }}
    onKeyDown={event => {
      const direction = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 0;
      if (disabled || (!direction && event.key !== "Home" && event.key !== "End")) return;
      const index = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : (selected + direction + options.length) % options.length;
      event.preventDefault();
      onChange(options[index].value);
      event.currentTarget.querySelectorAll("button")[index]?.focus();
    }}>
    <span className="liquid-slider-thumb" aria-hidden="true" style={{ width: `${100 / options.length}%`, transform: `translate3d(${(preview ?? selected) * 100}%, 0, 0)` }} />
    {options.map((option, index) => <button key={String(option.value)} type="button" role="radio" aria-checked={index === selected}
      tabIndex={index === selected ? 0 : -1} disabled={disabled} onClick={() => onCommit(option.value)}>{option.label}</button>)}
  </div>;
}

export function LiquidGlassToggle(props: { value: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean; size?: "sm" | "md" }) {
  return <SegmentedControl size="sm" {...props} options={booleanOptions} />;
}

export { SegmentedControl as LiquidGlassSlider };
