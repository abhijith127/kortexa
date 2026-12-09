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
