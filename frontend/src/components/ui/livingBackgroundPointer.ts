type Spring = { value: number; velocity: number };

function step(spring: Spring, target: number, dt: number) {
  spring.velocity += (40 * (target - spring.value) - 12 * spring.velocity) * dt;
  spring.value += spring.velocity * dt;
  if (Math.abs(target - spring.value) < .005 && Math.abs(spring.velocity) < .025) {
    spring.value = target;
    spring.velocity = 0;
  }
}

const spring = (): Spring => ({ value: 0, velocity: 0 });

export function connectBackgroundPointer(field: HTMLElement, cursor: HTMLElement, ripples: HTMLElement) {
  const glows = Array.from(field.querySelectorAll<HTMLElement>(".living-background__glow"), element => ({
    element, x: spring(), y: spring(), centerX: 0, centerY: 0,
  }));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const forced = matchMedia("(forced-colors: active)");
  const root = document.documentElement;
  const pointer = { x: 0, y: 0, lastMove: -Infinity };
  const trail = { x: 0, y: 0, opacity: 0 };
  let canAnimate = false;
  let frame = 0;
  let lastFrame = 0;
  let lastMeasure = -Infinity;
  let nearest: typeof glows[number] | undefined;

  function advance(time: number) {
    frame = 0;
    const dt = Math.max(0, Math.min((time - lastFrame) / 1000, .032));
    lastFrame = time;
    const active = time - pointer.lastMove < 1500;
    if (active && time - lastMeasure >= 160) {
      for (const glow of glows) {
        const bounds = glow.element.getBoundingClientRect();
        glow.centerX = bounds.left + bounds.width / 2 - glow.x.value;
        glow.centerY = bounds.top + bounds.height / 2 - glow.y.value;
      }
      lastMeasure = time;
    }
    const distance = (glow: typeof glows[number]) => (glow.centerX - pointer.x) ** 2 + (glow.centerY - pointer.y) ** 2;
    const target = active ? glows.reduce((best, glow) => distance(glow) < distance(best) ? glow : best) : undefined;
    if (target !== nearest) {
      nearest?.element.removeAttribute("data-pulled");
      target?.element.setAttribute("data-pulled", "");
      nearest = target;
    }

    let moving = false;
    for (const glow of glows) {
      const pulled = glow === nearest;
      if (!pulled && !glow.x.value && !glow.y.value) continue;
      const dx = pointer.x - glow.centerX;
      const dy = pointer.y - glow.centerY;
      const pull = pulled ? Math.min(.26, 145 / Math.max(1, Math.hypot(dx, dy))) : 0;
      step(glow.x, dx * pull, dt);
      step(glow.y, dy * pull, dt);
      glow.element.style.translate = `${glow.x.value.toFixed(2)}px ${glow.y.value.toFixed(2)}px`;
      moving ||= glow.x.value !== 0 || glow.y.value !== 0;
    }

    const lag = 1 - Math.exp(-dt * 14);
    trail.x += (pointer.x - trail.x) * lag;
    trail.y += (pointer.y - trail.y) * lag;
    trail.opacity += ((active ? 1 : 0) - trail.opacity) * lag;
    if (!active && trail.opacity < .005) trail.opacity = 0;
    cursor.style.transform = `translate3d(${trail.x.toFixed(2)}px,${trail.y.toFixed(2)}px,0)`;
    cursor.style.opacity = trail.opacity.toFixed(3);
    if (active || moving || trail.opacity) frame = requestAnimationFrame(advance);
  }

  function move(event: PointerEvent) {
    if (!canAnimate || event.pointerType !== "mouse") return;
    if (!trail.opacity && !frame) {
      trail.x = event.clientX;
      trail.y = event.clientY;
    }
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.lastMove = performance.now();
    if (!frame) {
      lastFrame = pointer.lastMove;
      lastMeasure = -Infinity;
      frame = requestAnimationFrame(advance);
    }
  }

  function leave(event: PointerEvent) {
    if (!event.relatedTarget) pointer.lastMove = -Infinity;
  }

  function drop(event: PointerEvent) {
    if (!canAnimate || !event.isPrimary || event.button !== 0) return;
    if (event.pointerType !== "mouse") pointer.lastMove = -Infinity;
    const ripple = document.createElement("i");
    ripple.className = "living-background__ripple";
    ripple.style.left = `${event.clientX}px`;
    ripple.style.top = `${event.clientY}px`;
    ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
    if (ripples.childElementCount >= 6) ripples.firstElementChild?.remove();
    ripples.append(ripple);
  }

  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    pointer.lastMove = -Infinity;
    trail.opacity = 0;
    cursor.style.removeProperty("opacity");
    nearest = undefined;
    for (const glow of glows) {
      for (const axis of [glow.x, glow.y]) Object.assign(axis, { value: 0, velocity: 0 });
      glow.element.style.removeProperty("translate");
      glow.element.removeAttribute("data-pulled");
    }
    ripples.replaceChildren();
  }

  function syncPreferences() {
    canAnimate = !document.hidden && !reduced.matches && !forced.matches &&
      !root.classList.contains("reduce-motion") && root.dataset.theme !== "contrast";
    if (!canAnimate) reset();
  }

  const observer = new MutationObserver(syncPreferences);
  observer.observe(root, { attributes: true, attributeFilter: ["class", "data-theme"] });
  reduced.addEventListener("change", syncPreferences);
  forced.addEventListener("change", syncPreferences);
  document.addEventListener("visibilitychange", syncPreferences);
  window.addEventListener("pointermove", move, { passive: true, capture: true });
  window.addEventListener("pointerout", leave, { passive: true });
  window.addEventListener("pointerdown", drop, { passive: true, capture: true });
  syncPreferences();

  return () => {
    observer.disconnect();
    reduced.removeEventListener("change", syncPreferences);
    forced.removeEventListener("change", syncPreferences);
    document.removeEventListener("visibilitychange", syncPreferences);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerout", leave);
    window.removeEventListener("pointerdown", drop, true);
    reset();
  };
}
