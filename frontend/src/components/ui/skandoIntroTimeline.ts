export const INTRO_SECONDS = 18;
export const ELEVATION_SECONDS = 4;
const REMOVAL_START = .35;
const REMOVAL_SECONDS = 1.5;
const CLEAR_FRACTION = .5;
const HOLD_SECONDS = 1.25;
export const REVEAL_SECONDS = 4 + REMOVAL_START + REMOVAL_SECONDS * CLEAR_FRACTION;

export function unit(value: number) {
  return Math.max(0, Math.min(1, value));
}

export function smooth(value: number) {
  const t = unit(value);
  return t * t * (3 - 2 * t);
}

export function elevationFrame(seconds: number) {
  const clear = REVEAL_SECONDS - 4;
  const holding = seconds >= clear && seconds <= clear + HOLD_SECONDS;
  const animationTime = seconds - REMOVAL_START - (seconds >= clear ? Math.min(seconds - clear, HOLD_SECONDS) : 0);
  return {
    glasses: holding ? CLEAR_FRACTION : unit(animationTime / REMOVAL_SECONDS),
    flare: seconds >= clear ? 1 : 0,
    holding,
    approach: smooth((Math.min(seconds, clear) - .12) / (clear - .12)),
  };
}
