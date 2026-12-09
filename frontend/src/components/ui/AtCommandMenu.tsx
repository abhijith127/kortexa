import { Fragment, useEffect, useLayoutEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";

const commands = [
  ["attendance", "Attendance Guard", "0t"], ["cgpa", "CGPA Engine", "0t"],
  ["math", "Symbolic & Implicit Math", "0t"], ["study-cards", "Concept Cards · DEF | RULE | EX", "0t"], ["vault", "Component Vault", "0t"],
  ["scaffold", "New Project Skeleton", "Studio"], ["ast-slice", "AST Slice", "Studio"],
  ["auto-repair", "Repair an Error", "Studio"], ["from-resume", "Use Saved Resume", "Context"],
  ["from-notes", "Use Saved Lab Notes", "Context"], ["send-to-studio", "Promote to Forge", "Studio"],
  ["recall", "Memory Vault", "0t"], ["macro", "Local macro deck", "Context"], ["council", "Model Council", "Context"],
  ["app", "App Launcher", "Action Gate"], ["system", "App Bridge Status", "Action Gate"],
] as const;

const slashCommands = [
  ["compact", "Compact the activity history", "Session"],
  ["undo", "Rewind the last checkpoint", "Session"],
  ["test", "Run tests through the local bridge", "Verification"],
  ["commit", "Prepare a review bundle and commit message", "Review"],
  ["explain", "Explain the selected source file", "Context"],
  ["diff", "Open Patch Diff", "Review"],
] as const;

function matches(query: string, description: string) {
  let cursor = 0;
  for (const character of description) if (character === query[cursor]) cursor++;
  return cursor === query.length;
}

function AtCommandMenu({ id, anchor, active, children }: { id: string; anchor: HTMLInputElement | HTMLTextAreaElement | null; active: number; children: ReactNode }) {
  const popup = useRef<HTMLDivElement>(null);
  const glider = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const highlight = glider.current;
    const row = document.getElementById(`${id}-${active}`);
    if (!highlight || !row) return;
    function position() {
      highlight!.style.transform = `translate3d(0,${row!.offsetTop}px,0)`;
      highlight!.style.setProperty("--at-height", `${row!.offsetHeight}px`);
    }
    position();
    const observer = new ResizeObserver(position);
    if (row.parentElement) observer.observe(row.parentElement);
    return () => observer.disconnect();
  }, [id, active, children]);
  useEffect(() => {
    function position() {
      if (!anchor || !popup.current) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(340, window.innerWidth - 24);
      const topSpace = rect.top - 12;
      const openAbove = topSpace >= 150 || window.innerHeight - rect.bottom < topSpace;
      popup.current.toggleAttribute("data-below", !openAbove);
      popup.current.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`;
      popup.current.style.width = `${width}px`;
      popup.current.style.maxHeight = `${Math.max(60, Math.min(330, openAbove ? topSpace : window.innerHeight - rect.bottom - 12))}px`;
      popup.current.style.top = openAbove ? "auto" : `${rect.bottom + 6}px`;
      popup.current.style.bottom = openAbove ? `${window.innerHeight - rect.top + 6}px` : "auto";
      popup.current.style.visibility = "visible";
    }
    position();
    const observer = new ResizeObserver(position);
    if (anchor) observer.observe(anchor);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [anchor]);
  return createPortal(<div ref={popup} className="at-menu" role="listbox" id={id} aria-label="Tasks and skills"><div className="at-menu-body" role="presentation"><span ref={glider} className="at-menu-glider" aria-hidden="true" />{children}</div></div>, document.body);
}

export function useAtCommands(value: string, change: (value: string) => void, files?: readonly string[]) {
  const id = useId();
  const control = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const [position, setPosition] = useState(0);
  const [index, setIndex] = useState(0);
  const [closed, setClosed] = useState(false);
  const trigger = value.slice(0, position).match(files ? /(?:^|\s)([@/])([^\s@/]*)$|(?:^|\s)(@)([^\s@]*)$/ : /(@)([a-z\d-]*)$/i);
  const prefix = trigger?.[1] ?? trigger?.[3] ?? "@";
  const term = trigger?.[2] ?? trigger?.[4] ?? "";
  const query = term.toLowerCase();
  const fileOptions = (files ?? []).map(path => [encodeURIComponent(path), path, "Project file"] as const);
  const choices = prefix === "/" ? slashCommands : [...fileOptions, ...commands];
  const results = trigger ? choices.flatMap(item => {
    const [name, title] = item;
    const description = `${name} ${title.toLowerCase()}`;
    const score = name === query ? 0 : name.startsWith(query) ? 1 : description.includes(query) ? 2 : matches(query, description) ? 3 : -1;
    return score < 0 ? [] : [{ item, score }];
  }).sort((left, right) => left.score - right.score).map(match => match.item) : [];
  const open = !closed && results.length > 0;
  const active = Math.min(index, results.length - 1);

  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, id, open]);

  function select(name: string) {
    if (!trigger) return;
    const start = position - term.length - 1;
    const before = value.slice(0, start);
    const boundary = before && !/\s$/.test(before) ? " " : "";
    change(`${before}${boundary}${prefix}${name} ${value.slice(position).replace(/^[a-z\d-]* */i, "")}`);
    setClosed(true);
    requestAnimationFrame(() => { control.current?.focus(); control.current?.setSelectionRange(start + boundary.length + name.length + 2, start + boundary.length + name.length + 2); });
  }

  function browse() {
    const input = control.current;
    if (!input || input.disabled) return;
    const start = input.selectionStart ?? value.length;
    const prefix = value.slice(0, start);
    const trigger = prefix && !/\s$/.test(prefix) ? " @" : "@";
    const caret = start + trigger.length;
    input.focus();
    change(prefix + trigger + value.slice(input.selectionEnd ?? start));
    setPosition(caret);
    setIndex(0);
    setClosed(false);
    requestAnimationFrame(() => input.setSelectionRange(caret, caret));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (!open || event.nativeEvent.isComposing) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setIndex((active + results.length + (event.key === "ArrowDown" ? 1 : -1)) % results.length);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setClosed(true);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      select(results[active][0]);
    } else return false;
    return true;
  }

  return {
    control,
    browse,
    update: (next: string, caret: number) => { change(next); setPosition(caret); setIndex(0); setClosed(false); },
    caret: (caret: number) => setPosition(caret),
    close: () => setClosed(true),
    onKeyDown,
    inputProps: { "aria-expanded": open, "aria-controls": open ? id : undefined, "aria-activedescendant": open ? `${id}-${active}` : undefined, "aria-autocomplete": "list" as const },
    menu: open ? <AtCommandMenu id={id} anchor={control.current} active={active}>
      {results.map(([name, title, group], i) => <Fragment key={name}>
        {!query && (i === 0 || group !== "0t" && results[i - 1][2] === "0t") && <span className="at-menu-heading" role="presentation">{group === "0t" ? "Deterministic Skills · 0t" : "Studio & Context Actions"}</span>}
        <button type="button" tabIndex={-1} role="option" id={`${id}-${i}`} aria-selected={active === i} data-cursor="interactive"
        onPointerDown={event => event.preventDefault()} onClick={() => select(name)}><span className="at-pill">{group === "Project file" ? "File" : `${prefix}${name}`}</span><span>{title}</span><small>{group}</small></button></Fragment>)}
    </AtCommandMenu> : null,
    tokens: commands.filter(([name]) => value.split(/\s+/).includes(`@${name}`)).map(([name]) => name),
  };
}

export function AtTokens({ tokens }: { tokens: readonly string[] }) {
  return tokens.length ? <div className="at-tokens">{tokens.map(token => <span key={token} className="at-pill">@{token}</span>)}</div> : null;
}
