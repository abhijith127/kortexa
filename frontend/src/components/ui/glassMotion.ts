import { flushSync } from "react-dom";

export function prefersStillness() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion");
}

let active: ViewTransition | undefined;

export function transitionGlass(update: () => void) {
  if (!document.startViewTransition || active || prefersStillness() || document.hidden) {
    update();
    return;
  }
  const transition = document.startViewTransition(() => flushSync(update));
  active = transition;
  // A skipped browser snapshot still commits the React update.
  void transition.ready.catch(() => undefined);
  const finish = () => { if (active === transition) active = undefined; };
  void transition.finished.then(finish, finish);
}

/*
 * Shared element transitions: one element grows into the next view instead of being swapped.
 * The source gets a view-transition-name for the "before" snapshot; after the update the target gets the
 * same name for the "after" snapshot, and the browser morphs position, size and look between them.
 */
const MORPH = "kx-morph";
let lastMorph: { key: string; target: HTMLElement } | undefined;

function canMorph() {
  return Boolean(document.startViewTransition) && !active && !prefersStillness() && !document.hidden;
}

export function morphTransition(source: Element | null | undefined, update: () => void, findTarget: () => Element | null | undefined) {
  if (!(source instanceof HTMLElement) || !canMorph()) { update(); return; }
  source.style.viewTransitionName = MORPH;
  let target: HTMLElement | undefined;
  const transition = document.startViewTransition(async () => {
    flushSync(update);
    if (source.isConnected) source.style.viewTransitionName = "";
    // A lazily loaded panel may need a moment to appear; wait a few frames (at most ~500ms) for it.
    let found = findTarget();
    const deadline = performance.now() + 500;
    while (!(found instanceof HTMLElement) && performance.now() < deadline) {
      await new Promise(resolve => window.setTimeout(resolve, 16));
      found = findTarget();
    }
    if (found instanceof HTMLElement && found !== source) { target = found; found.style.viewTransitionName = MORPH; }
  });
  active = transition;
  void transition.ready.catch(() => undefined);
  const finish = () => {
    if (source.isConnected) source.style.viewTransitionName = "";
    if (target) target.style.viewTransitionName = "";
    if (active === transition) active = undefined;
  };
  void transition.finished.then(finish, finish);
}

/** Open a panel (role="dialog") from a card: the card grows into the panel. Closing it with morphBack shrinks it home. */
export function morphIntoDialog(source: Element | null | undefined, key: string, update: () => void) {
  const before = new Set(document.querySelectorAll('[role="dialog"]'));
  morphTransition(source, update, () => {
    const dialog = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find(element => !before.has(element));
    if (dialog) lastMorph = { key, target: dialog };
    return dialog;
  });
}

export function morphBack(update: () => void) {
  const morph = lastMorph;
  lastMorph = undefined;
  if (!morph?.target.isConnected) { update(); return; }
  morphTransition(morph.target, update, () => document.querySelector(`[data-morph-key="${CSS.escape(morph.key)}"]`));
}
