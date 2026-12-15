import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";

import { prefersStillness } from "../ui/glassMotion";
import { Pill, SegmentedControl } from "../ui/Glass";

export function DrawerSlider<T extends string | boolean>({ options, label, value, onCommit }: {
  options: readonly { value: T; label: string }[];
  label: string;
  value: T;
  onCommit: (value: T) => void;
}) {
  const [draft, setDraft] = useState(value);
  return <SegmentedControl options={options} label={label} value={draft} onChange={setDraft} onCommit={onCommit} />;
}

export function HeaderChip({ label, value, children, className = "", width = 350, icon, chipClassName = "" }: {
  label: string;
  value: string;
  icon?: ReactNode;
  chipClassName?: string;
  children: (close: () => void) => ReactNode;
  className?: string;
  width?: number;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || leaving) return;
    const button = trigger.current;
    const popup = panel.current;
    if (!button || !popup) return;

    const panelLimit = width;
    function position(anchor: HTMLButtonElement, surface: HTMLDivElement) {
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? window.innerHeight;
      const gutter = 12;
      const panelWidth = Math.min(panelLimit, Math.max(0, width - gutter * 2));
      const right = left + width - gutter;
      surface.style.width = `${panelWidth}px`;
      surface.style.left = `${Math.max(left + gutter, Math.min(rect.left, right - panelWidth))}px`;
      const below = top + height - rect.bottom - gutter;
      const above = rect.top - top - gutter;
      const placeAbove = below < surface.scrollHeight + 8 && above > below;
      surface.style.maxHeight = `${Math.max(0, (placeAbove ? above : below) - 8)}px`;
      surface.style.top = `${placeAbove ? Math.max(top + gutter, rect.top - surface.offsetHeight - 8) : rect.bottom + 8}px`;
    }

    const align = () => position(button, popup);
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !popup.contains(event.target) && !button.contains(event.target)) setLeaving(true);
    };
    const focusOutside = (event: FocusEvent) => {
      if (event.target instanceof Node && !popup.contains(event.target) && !button.contains(event.target)) setLeaving(true);
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setLeaving(true);
      button.focus();
    };
    align();
    (popup.querySelector<HTMLElement>('[aria-checked="true"]') ?? popup.querySelector("button"))?.focus({ preventScroll: true });
    const observer = new ResizeObserver(align);
    observer.observe(button);
    window.addEventListener("resize", align);
    window.addEventListener("scroll", align, true);
    window.visualViewport?.addEventListener("resize", align);
    window.visualViewport?.addEventListener("scroll", align);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", focusOutside);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", align);
      window.removeEventListener("scroll", align, true);
      window.visualViewport?.removeEventListener("resize", align);
      window.visualViewport?.removeEventListener("scroll", align);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", focusOutside);
      document.removeEventListener("keydown", keyboard, true);
    };
  }, [open, leaving, width]);

  useLayoutEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => { setOpen(false); setLeaving(false); }, prefersStillness() ? 0 : 120);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  function close() {
    setLeaving(true);
    trigger.current?.focus({ preventScroll: true });
  }

  return <>
    <Pill ref={trigger} className={`topbar-chip ${chipClassName}`} aria-label={`${label}: ${value}`} aria-expanded={open && !leaving}
      aria-controls={open ? id : undefined} onClick={() => {
        if (open && !leaving) setLeaving(true);
        else { setLeaving(false); setOpen(true); }
      }}>{icon}{value}</Pill>
    {open && createPortal(<div id={id} ref={panel} className={`glass-panel glass-card topbar-popover ${className}`} role="group" aria-label={label} data-leaving={leaving || undefined} {...(leaving ? { inert: "" } : {})}>
      {children(close)}
    </div>, document.body)}
  </>;
}
