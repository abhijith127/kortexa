import { skandoActions } from "./skandoActions";
import { Mascot } from "./SkandoMascot";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { LiquidGlassSlider } from "./LiquidGlassSlider";
import { kortiEvent } from "./kortiEvents";
import "./korti.css";

const modes = ["Corner", "Roam", "Dock Prompt", "Quiet"] as const;
const moods = ["Calm", "Hype", "Focus"] as const;
const tints = ["Obsidian Cyan", "Electric Violet", "Emerald Forge", "Sunset Amber"] as const;
const triggers = ["attendance", "cgpa", "study-cards", "scaffold", "ast-slice", "recall", "app", "macro"];
const options = <T extends string>(values: readonly T[]) => values.map(value => ({ value, label: value }));
type Snapshot = { bank?: number; saved?: number; engine?: string; receipt?: string; macros?: string[]; alias?: string; offline?: boolean };
const kortiSize = { width: 36, height: 64 };
const gravity = 2600;
const heavyCrouch = 360;
const tiredRecovery = 3200;
const dustOff = 690;
const heavyRecovery = heavyCrouch + tiredRecovery + dustOff;
const sessionLimit = 60 * 60_000;
const chairPoses = {
  morning: ["morning-coffee", "chair-read", "chair-rest"],
  midday: ["chair-sip", "chair-read", "chair-rest"],
  afternoon: ["chair-snack", "chair-yawn", "chair-rest"],
  evening: ["evening-headphones", "evening-orb", "evening-glider"],
  night: ["night-eyes", "night-nap", "night-nap"],
} as const;
type DayPeriod = keyof typeof chairPoses;
const activeReactions = new Set(["thinking", "streaming", "alert", "error", "zero", "win", "success"]);
const greetings = ["greet-wave", "greet-bow", "greet-spin"] as const;
const floor = () => Math.max(0, innerHeight - kortiSize.height - 10);
const leftEdge = 16;
const rightEdge = () => Math.max(leftEdge, innerWidth - kortiSize.width - 16);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
type Point = { x: number; y: number; time: number };
type Ledge = { phase: "climb" | "sit" | "exit"; side: -1 | 1; edge: number; since: number };
type Drag = {
  id: number;
  start: Point;
  pointer: Point;
  samples: Point[];
  offsetX: number;
  offsetY: number;
  moved: boolean;
};
type Dust = { id: number; x: number; y: number; puffs: CSSProperties[] };
const activityEvents = ["pointermove", "mousemove", "pointerdown", "mousedown", "keydown", "scroll", "touchstart", "click", "korti:prompt-submit", "korti:composer-expand"];

function dayPeriod(override?: string): DayPeriod {
  if (override && Object.hasOwn(chairPoses, override)) return override as DayPeriod;
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < 360 || minutes >= 1350) return "night";
  if (minutes < 600) return "morning";
  if (minutes >= 1080) return "evening";
  return minutes >= 780 && minutes < 900 ? "afternoon" : "midday";
}

function idleFidget(idle: number, time: DayPeriod, hasPointer: boolean) {
  if (idle < 15000 || idle >= 45000) return "";
  if (idle < 19000) return "watch-check";
  if (idle < 25000) return hasPointer ? "cursor-curiosity" : "heel-balance";
  if (idle < 33000) return "wall-lean";
  if (idle < 37000) return time === "evening" ? "evening-glider" : "heel-spin";
  if (idle < 41000) return "juggle";
  return "";
}

function createMotion() {
  return {
    x: 20, y: 80, vx: 0, vy: 0, theta: 0, facing: 1, limbLag: 0, limbLift: 0,
    isGrounded: false, bounced: false, stridePhase: 0,
    targetX: null as number | null, idleUntil: 0, lastFloor: floor(),
    impactAt: -Infinity, impact: null as "land-heavy" | "land-light" | null,
  };
}
type Motion = ReturnType<typeof createMotion>;

function sampleDrag(drag: Drag, point: Point) {
  const samples = drag.samples;
  samples.push(point);
  if (samples.length > 4) samples.shift();
  const start = samples.find(sample => point.time - sample.time <= 85) ?? point;
  const seconds = Math.max(.012, (point.time - start.time) / 1000);
  return {
    vx: clamp((point.x - start.x) / seconds, -1800, 1800),
    vy: clamp((point.y - start.y) / seconds, -2200, 2200),
  };
}

function advanceFall(p: Motion, dt: number, time: number, floorY: number, maxX: number, onImpact: (x: number, y: number) => void) {
  // Short substeps resolve fast throws consistently even when a frame is delayed.
  const steps = Math.max(1, Math.ceil(dt * 120));
  const step = dt / steps;
  for (let index = 0; index < steps && !p.isGrounded; index++) {
    p.x += p.vx * step;
    if (p.x < leftEdge || p.x > maxX) {
      p.x = clamp(p.x, leftEdge, maxX);
      p.vx *= -.4;
    }
    p.vy += gravity * step;
    p.y += p.vy * step;
    if (p.y < floorY || p.vy < 0) continue;

    p.y = floorY;
    if (p.vy > 220) onImpact(p.x + kortiSize.width / 2, floorY + kortiSize.height - 1);
    if (p.vy > 180 && !p.bounced) {
      p.impactAt = time;
      p.impact = p.vy > 950 ? "land-heavy" : "land-light";
      p.idleUntil = time + (p.impact === "land-heavy" ? heavyRecovery : 220 + 1800);
      if (p.impact === "land-light") {
        p.bounced = true;
        p.vx *= .35;
        p.vy *= -.22;
        continue;
      }
    }
    p.isGrounded = true;
    p.vx = p.vy = 0;
    if (!p.impact) p.idleUntil = time + 1800;
  }
}

const crossesFloor = (rect: DOMRect, y: number) => rect.height > 0 && rect.width > 0 && rect.top < y + kortiSize.height && rect.bottom > y;
const overlapsHorizontally = (rect: DOMRect, x: number) => rect.left < x + kortiSize.width && rect.right > x;

function patrolTarget(x: number, maxX: number, obstacles: DOMRect[], preferred?: number) {
  const clear = (candidate: number) => obstacles.every(rect => !overlapsHorizontally(rect, candidate));
  if (preferred !== undefined) {
    const candidate = clamp(preferred, leftEdge, maxX);
    if (clear(candidate) && Math.abs(candidate - x) >= 24) return candidate;
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = leftEdge + Math.random() * (maxX - leftEdge);
    if (Math.abs(candidate - x) >= 24 && clear(candidate)) return candidate;
  }
  const edge = x < (leftEdge + maxX) / 2 ? maxX : leftEdge;
  return Math.abs(edge - x) >= 24 ? edge : null;
}

function clearParkingSpot(x: number, maxX: number, obstacles: DOMRect[]) {
  if (!obstacles.some(rect => overlapsHorizontally(rect, x))) return x;
  const candidates = obstacles.flatMap(rect => [rect.left - kortiSize.width - 1, rect.right + 1]);
  return candidates.map(candidate => clamp(candidate, leftEdge, maxX))
    .filter(candidate => obstacles.every(rect => !overlapsHorizontally(rect, candidate)))
    .sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0] ?? x;
}

export { Mascot } from "./SkandoMascot";

export function KortiCompanion() {
  const body = useRef<HTMLButtonElement>(null);
  const deck = useRef<HTMLElement>(null);
  const motion = useRef<Motion>();
  const ledge = useRef<Ledge>();
  const promptInteraction = useRef(-Infinity);
  const drag = useRef<Drag>();
  const suppressClick = useRef(false);
  const clickTimer = useRef(0);
  const greetingIndex = useRef(0);
  const placeDeck = useRef<() => void>();
  const beatRef = useRef("");
  const reaction = useRef({ pose: "idle", until: 0 });
  const lifecycle = useRef({
    lastActivity: performance.now(), morningChecked: false, forced: false, sleeping: false, sleepStartedAt: 0, wakingUntil: 0,
    seatedAt: 0, chairWakeAt: -Infinity,
    period: null as DayPeriod | null, morningRoutineAt: -Infinity,
    lastBlink: -Infinity, nextBlink: 0, doubleBlink: false,
    activeTime: 0, careAt: Infinity, successAt: Infinity, jumped: false,
  });
  const dustSerial = useRef(0);
  const dustTimers = useRef(new Set<number>());
  const [dust, setDust] = useState<Dust[]>([]);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<typeof modes[number]>("Corner");
  const [personality, setPersonality] = useState<typeof moods[number]>("Calm");
  const [tint, setTint] = useState<typeof tints[number]>("Obsidian Cyan");
  const [sound, setSound] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot>({});
  const [compression, setCompression] = useState<number>();
  const [payload, setPayload] = useState("");
  const [scratch, setScratch] = useState("");
  const [sprint, setSprint] = useState(0);
  const [paused, setPaused] = useState(0);
  const begin = useRef(Date.now());
  const [clock, setClock] = useState(Date.now());
  const [quiz, setQuiz] = useState<{ until: number; score: number; n: number }>();
  const [answer, setAnswer] = useState("");

  useEffect(() => {
    const timers = dustTimers.current;
    return () => {
      timers.forEach(timer => window.clearTimeout(timer));
      window.clearTimeout(clickTimer.current);
    };
  }, []);

  useEffect(() => {
    const refresh = window.setInterval(() => setClock(Date.now()), 1000);
    const receive = (event: Event) => setSnapshot((event as CustomEvent<Snapshot>).detail);
    const ast = (event: Event) => setCompression((event as CustomEvent<number>).detail);
    window.addEventListener("korti:ast", ast);
    window.addEventListener("korti:snapshot", receive);
    return () => { window.clearInterval(refresh); window.removeEventListener("korti:snapshot", receive); window.removeEventListener("korti:ast", ast); };
  }, []);

  useEffect(() => {
    const node = body.current;
    if (!node) return;
    const p = motion.current ??= createMotion();
    const life = lifecycle.current;
    const root = document.documentElement;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let previousTime = performance.now();
    let nextSample = 0;
    let phase = node.dataset.phase ?? "";
    let sign = false;
    let thinking = false;
    let typing = false;
    let keyboard = false;
    let stream: Element | null | undefined;
    let otherObstacles: DOMRect[] = [];
    let mindspaceComposer: Element | null = null;
    let promptEdge: number | undefined;
    let promptCenter: number | undefined;
    let focus: Point | undefined;
    let promptLook: Point | undefined;
    let promptExpanded = false;
    let gazeX = 0, gazeY = 0;
    let duck = 0;
    let lastImpact = p.impactAt;
    let shakeSample: Point | undefined;
    let pointerDirection = 0;
    let reversals = 0;
    let lastShake = -Infinity;
    let highFiveSince = 0;
    let highFiveDone = false;
    let greetingAt = Infinity;
    let idleAction = "";
    const still = () => media.matches || root.classList.contains("reduce-motion");
    const blink = (time: number, twice = false) => {
      life.lastBlink = time;
      life.doubleBlink = twice;
      life.nextBlink = time + 2800 + Math.random() * 2700;
    };
    const wake = (time: number) => {
      if (time - life.lastActivity >= 300_000) life.activeTime = 0;
      life.lastActivity = time;
      if (life.sleeping) {
        life.sleeping = false;
        life.wakingUntil = time + (still() ? 0 : 1400);
        life.morningRoutineAt = life.wakingUntil;
        blink(time + 310, true);
        p.idleUntil = life.wakingUntil;
      }
      if (life.seatedAt) {
        life.seatedAt = 0;
        life.chairWakeAt = time;
        p.idleUntil = time + (still() ? 0 : 260);
      }
    };
    const jump = (speed: number) => {
      p.vy = -speed;
      p.isGrounded = false;
      p.bounced = false;
      p.impact = null;
      p.targetX = null;
    };
    const activity = (event: Event) => {
      const time = performance.now();
      if (life.careAt !== Infinity && ["mousedown", "touchstart", "keydown", "input", "click"].includes(event.type)) {
        life.careAt = Infinity;
        life.activeTime = 0;
        p.targetX = null;
      }
      if (event.type === "pointermove" && event instanceof PointerEvent) {
        const near = Math.hypot(event.clientX - p.x - 18, event.clientY - p.y - 18) < 52;
        const tracking = near && !still() && !drag.current && !open && p.isGrounded && time - lastShake > 1800;
        if (!tracking || !shakeSample || time - shakeSample.time > 210) {
          reversals = 0;
          pointerDirection = 0;
        } else {
          const distance = event.clientX - shakeSample.x;
          const direction = Math.sign(distance);
          if (Math.abs(distance) > 8) {
            if (pointerDirection && direction !== pointerDirection && ++reversals >= 4) {
              reaction.current = { pose: "peekaboo", until: time + 780 };
              lastShake = time;
              reversals = 0;
            }
            pointerDirection = direction;
          }
        }
        shakeSample = { x: event.clientX, y: event.clientY, time };
      }
      if (event.type === "pointermove" && node.dataset.pose === "cursor-curiosity" && !still()) {
        reaction.current = { pose: "cursor-reach", until: time + 780 };
      }
      if (event instanceof MouseEvent) focus = { x: event.clientX, y: event.clientY, time };
      wake(time);
    };
    const spawnDust = (x: number, y: number) => {
      const id = ++dustSerial.current;
      const count = 7 + Math.floor(Math.random() * 5);
      const puffs = Array.from({ length: count }, (_, i) => ({
        "--dust-start": `${(i / (count - 1) - .5) * 20}px`,
        "--dust-x": `${(i / (count - 1) - .5) * (56 + Math.random() * 24)}px`,
        "--dust-y": `${-3 - Math.random() * 8}px`,
        "--dust-duration": `${450 + Math.random() * 250}ms`,
      } as CSSProperties));
      setDust(bursts => [...bursts, { id, x, y, puffs }]);
      const timer = window.setTimeout(() => {
        dustTimers.current.delete(timer);
        setDust(bursts => bursts.filter(burst => burst.id !== id));
      }, 710);
      dustTimers.current.add(timer);
    };
    const reactTo = (gesture: string) => {
      const now = performance.now();
      if (gesture === "greeting") {
        greetingAt = now + 120;
        reaction.current = { pose: "flinch", until: greetingAt };
        blink(now, true);
        return;
      }
      if (activeReactions.has(gesture)) wake(now);
      reaction.current = { pose: gesture, until: now + (gesture === "error" || gesture === "alert" ? 1800 : 1100) };
      if (gesture === "thinking") p.idleUntil = now;
      if (gesture === "streaming") p.vx = 0;
      const recovering = p.impact === "land-heavy" && now - p.impactAt < heavyRecovery;
      if ((gesture === "win" || gesture === "success" || gesture === "zero") && p.isGrounded
        && !recovering && !drag.current && !open && !still()) {
        life.jumped = gesture !== "zero";
        jump(gesture === "zero" ? 420 : 440);
      }
    };
    const pulse = () => reactTo("zero");
    const react = (event: Event) => reactTo((event as CustomEvent<string>).detail);
    const updateBeat = (event: Event) => { beatRef.current = (event as CustomEvent<string>).detail; };
    for (const event of [...activityEvents, "input"]) window.addEventListener(event, activity, { passive: true, capture: true });
    const promptFocus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest(".prompt-composer,.forge-composer")) activity(event);
    };
    const leavePromptLedge = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".morphing-composer")) promptInteraction.current = performance.now();
    };
    const resetFrameTime = () => { previousTime = performance.now(); };
    document.addEventListener("focusin", promptFocus);
    for (const event of ["pointerdown", "focusin", "input"]) document.addEventListener(event, leavePromptLedge, true);
    document.addEventListener("visibilitychange", resetFrameTime);
    window.addEventListener("kortexa-zero-token", pulse);
    window.addEventListener("korti:reaction", react);
    window.addEventListener("korti:beat", updateBeat);

    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      const elapsed = Math.max(0, Math.min(time, life.lastActivity + 60_000) - previousTime);
      const dt = clamp((time - previousTime) / 1000, 0, .12);
      previousTime = time;
      if (document.hidden) return;
      const floorY = floor();
      const maxX = rightEdge();
      const reduced = still();
      const intensity = root.dataset.motionIntensity;
      const motionScale = intensity === "soft" || mode === "Quiet" ? .45 : intensity === "rich" ? 1.18 : 1;
      const activeDrag = drag.current;
      const moved = activeDrag?.moved;
      const oldX = p.x, oldY = p.y;
      const morningSetting = node.dataset.morningSleep ?? root.dataset.morningSleep ?? document.body.dataset.morningSleep;
      const forcedMorning = morningSetting === "true";
      if (time >= nextSample || p.lastFloor !== floorY) {
        nextSample = time + 80;
        const period = dayPeriod(root.dataset.kortiTime);
        if ((!life.morningChecked || (forcedMorning && !life.forced) || (root.dataset.kortiTime === "morning" && life.period !== period))
          && (forcedMorning || (morningSetting !== "false" && mode === "Roam" && period === "morning"))) {
          life.sleeping = true;
          life.sleepStartedAt = time;
          life.wakingUntil = 0;
          p.y = floorY;
          p.vx = p.vy = 0;
          p.isGrounded = true;
          p.impact = p.targetX = null;
        }
        life.morningChecked = true;
        life.forced = forcedMorning;
        if (period !== life.period) {
          if (life.seatedAt) life.seatedAt = time;
          if (life.sleeping && period !== "morning" && !forcedMorning) wake(time);
          if (period !== "morning" && root.dataset.kortiTime) life.morningRoutineAt = -Infinity;
          node.dataset.circadian = period;
          life.period = period;
        }
        const boot = document.querySelector(".glass-boot-overlay");
        const login = document.querySelector(".auth-story-copy h1");
        const forge = Boolean(document.querySelector(".is-studio-view"));
        const nextPhase = boot ? "boot" : login ? "login" : forge ? "forge" : "chat";
        if (nextPhase !== phase) {
          if (phase && nextPhase !== "login") reactTo("leap");
          phase = nextPhase;
          node.dataset.phase = phase;
        }
        const prompt = document.querySelector(forge ? ".forge-composer" : ".prompt-composer");
        mindspaceComposer = !forge ? prompt : null;
        const promptRect = prompt?.getBoundingClientRect();
        promptEdge = promptRect?.right;
        promptCenter = promptRect && promptRect.left + promptRect.width / 2;
        const expanded = Boolean(prompt?.classList.contains("is-expanded"));
        if (expanded && !promptExpanded && promptRect) {
          promptLook = { x: promptRect.left + promptRect.width / 2, y: promptRect.top + 22, time };
          wake(time);
        }
        promptExpanded = expanded;
        if (life.sleeping && !forcedMorning && time - life.sleepStartedAt >= 350 && !boot && document.querySelector(".workspace-shell")) wake(time);
        const editor = document.activeElement;
        const typingInForge = forge && editor instanceof HTMLTextAreaElement && Boolean(editor.closest(".forge-source,.forge-editor,.forge-composer"));
        typing = typingInForge || Boolean(prompt?.contains(editor)) || expanded;
        keyboard = typingInForge || Boolean(forge && prompt?.contains(editor))
          || Boolean(expanded && (prompt?.hasAttribute("data-typing") || (prompt?.querySelector("textarea")?.value.length ?? 0) > 36));
        otherObstacles = Array.from(document.querySelectorAll(".forge-composer,.agent-template-bar button,.attach-menu-popover"))
          .map(element => element.getBoundingClientRect()).filter(rect => crossesFloor(rect, floorY));
        sign = phase === "login" && Boolean(document.querySelector(".provider-button:hover,.provider-button:focus-visible"));
        thinking = Boolean(document.querySelector(".assistant-thinking,.prompt-composer.is-answering,.forge-pipeline[data-running]"));
        node.toggleAttribute("data-listening", Boolean(document.querySelector(".glass-composer[data-listening]")));
        const reveal = document.querySelector(".response-reveal");
        if (reveal && stream !== undefined && reveal !== stream && phase === "chat") {
          reactTo("streaming");
          life.successAt = time + 1050;
        }
        stream = reveal;
      }
      // The Mindspace bar changes both width and position during a morph.
      const composerRect = mindspaceComposer?.getBoundingClientRect();
      const composerObstacle = composerRect && crossesFloor(composerRect, floorY)
        ? new DOMRect(composerRect.left - 2, composerRect.top, composerRect.width + 4, composerRect.height + 2) : undefined;
      const obstacles = composerObstacle ? [...otherObstacles, composerObstacle] : otherObstacles;

      p.x = clamp(p.x, leftEdge, maxX);
      if (p.isGrounded) p.y = floorY;
      else if (p.lastFloor !== floorY && p.y > floorY) p.y = floorY;
      p.lastFloor = floorY;

      const period = life.period ?? "midday";
      const idleFor = time - life.lastActivity;
      const inWorkspace = phase === "chat" || phase === "forge";
      if (inWorkspace) life.activeTime += elapsed;
      if (life.careAt >= 0 && time - life.careAt >= 8000) {
        life.careAt = Infinity;
        life.activeTime = 0;
      }
      const recoveryAge = p.impact === "land-heavy" ? time - p.impactAt - heavyRecovery : Infinity;
      const recovering = recoveryAge < 0;
      const morning = life.sleeping ? "morning-sleep" : time < life.wakingUntil ? "morning-wake" : "";
      if (time >= greetingAt) {
        greetingAt = Infinity;
        reaction.current = { pose: greetings[greetingIndex.current++ % greetings.length], until: time + 1050 };
      }
      if (time >= life.successAt && !recovering) {
        life.successAt = Infinity;
        reactTo("success");
      }
      const nearPalm = focus && Math.hypot(focus.x - p.x - (p.facing < 0 ? 3 : 33), focus.y - p.y - 10) <= 13;
      if (nearPalm && !reduced && p.isGrounded && !ledge.current && !recovering && !activeDrag && !open && !morning && !thinking) {
        highFiveSince ||= time;
        if (!highFiveDone && time - highFiveSince >= 490) {
          highFiveDone = true;
          reaction.current = { pose: "high-five", until: time + 750 };
          jump(335);
        }
      } else if (!nearPalm && p.isGrounded) {
        highFiveSince = 0;
        highFiveDone = false;
      }
      const raisePalm = Boolean(nearPalm && highFiveSince && !highFiveDone && p.isGrounded && !recovering && !open);
      const canRest = mode === "Roam" && inWorkspace && !open && !activeDrag && !thinking && !typing && !raisePalm;
      const resting = canRest && idleFor >= 4000 && recoveryAge >= 1300 && !morning && life.careAt === Infinity;
      const fidget = resting && !reduced ? idleFidget(idleFor, period, Boolean(focus)) : "";
      if (fidget !== idleAction) {
        if (fidget) life.seatedAt = 0;
        p.targetX = null;
        idleAction = fidget;
      }
      if (resting && !fidget && idleFor >= 12000 && p.isGrounded && !life.seatedAt
        && !obstacles.some(rect => overlapsHorizontally(rect, p.x))) life.seatedAt = time;
      const seated = resting && !fidget && life.seatedAt > 0;
      const rising = !seated && !moved && time - life.chairWakeAt < (reduced ? 0 : 260);
      const chairPose = seated ? idleFor >= 45000 ? period === "night" ? "night-nap" : "chair-nap" : chairPoses[period][Math.floor((time - life.seatedAt) / 7000) % 3]
        : rising ? "chair-rise" : "";
      const morningAge = time - life.morningRoutineAt;
      const standingRoutine = canRest && p.isGrounded && !seated && !fidget
        ? morningAge >= 0 && morningAge < 6300 ? morningAge < 4100 ? "morning-coffee" : "morning-warmup"
          : resting && period === "evening" && idleFor < 12000 ? idleFor < 8200 ? "evening-headphones" : "evening-orb"
          : resting && period === "night" && idleFor < 12000 ? "night-eyes"
          : resting && period === "midday" && idleFor < 12000 ? "midday-notes" : ""
        : "";
      if (inWorkspace && mode === "Roam" && life.activeTime >= sessionLimit && life.careAt === Infinity && !recovering) {
        life.careAt = -1;
        life.seatedAt = 0;
      }
      const careTarget = life.careAt === -1 && promptCenter !== undefined
        ? clearParkingSpot(clamp(promptCenter - kortiSize.width / 2, leftEdge, maxX), maxX, obstacles) : p.x;
      if (life.careAt === -1 && (reduced || Math.abs(p.x - careTarget) < 4)) life.careAt = time;
      const showingCare = life.careAt !== Infinity && life.careAt >= 0;
      const fidgetTarget = fidget === "wall-lean" ? p.x < innerWidth / 2 ? leftEdge : maxX
        : fidget === "cursor-curiosity" && focus ? clearParkingSpot(clamp(focus.x - 18, leftEdge, maxX), maxX, obstacles) : undefined;
      const prompting = Boolean(mindspaceComposer && (
        mindspaceComposer.contains(document.activeElement)
        || mindspaceComposer.classList.contains("is-answering")
        || mindspaceComposer.querySelector("textarea")?.value.trim()
        || time - promptInteraction.current < 2700
      ));
      const rimY = composerRect ? composerRect.top - kortiSize.height + 4 : -1;
      const eligibleRim = phase === "chat" && mode === "Roam" && !reduced && rimY >= 0 && rimY < floorY;
      const ledgeWasInterrupted = Boolean(ledge.current && (activeDrag || reduced || !eligibleRim));
      if (ledgeWasInterrupted) {
        ledge.current = undefined;
        if (!activeDrag && !reduced) jump(0);
      }
      if (!ledge.current && eligibleRim && composerRect && !prompting && !activeDrag && !open && !thinking
        && p.isGrounded && !recovering && !morning && life.careAt === Infinity && idleFor > 2600) {
        const side = p.x + 18 < composerRect.left + composerRect.width / 2 ? -1 : 1;
        ledge.current = { phase: "climb", side, edge: side < 0 ? composerRect.left : composerRect.right, since: time };
        life.seatedAt = 0;
        p.targetX = null;
      }
      let ledgePose = "";
      if (ledge.current && composerRect) {
        const perch = ledge.current;
        if ((prompting || thinking || life.careAt !== Infinity) && perch.phase !== "exit") {
          perch.phase = "exit";
          perch.since = time;
        }
        const edgeX = clamp(perch.edge - (perch.side < 0 ? 37 : -1), leftEdge, maxX);
        const nudge = (from: number, to: number, speed: number) => from + clamp(to - from, -speed * dt, speed * dt);
        if (perch.phase === "exit") {
          ledgePose = "rim-exit-hop";
          p.x = nudge(p.x, edgeX, 440);
          p.theta = perch.side * 9;
          if (time - perch.since >= 155 || Math.abs(p.x - edgeX) < 1) {
            ledge.current = undefined;
            jump(145);
            // The physical fall continues from the current rim height.
            p.vx = perch.side * 78;
          }
        } else {
          const rimEdge = perch.side < 0 ? composerRect.left : composerRect.right;
          perch.edge = rimEdge;
          const climbX = clamp(rimEdge - (perch.side < 0 ? 32 : 4), leftEdge, maxX);
          const seatX = clamp(rimEdge - (perch.side < 0 ? 3 : 33), leftEdge, maxX);
          if (perch.phase === "climb") {
            ledgePose = "ledge-climb";
            if (Math.abs(p.x - climbX) > 2 && p.y >= floorY - 1) p.x = nudge(p.x, climbX, 255);
            else {
              p.isGrounded = false;
              p.y = nudge(p.y, rimY, 190);
              if (Math.abs(p.y - rimY) < 1) p.x = nudge(p.x, seatX, 165);
              if (Math.abs(p.x - seatX) < 1 && p.y === rimY) {
                perch.phase = "sit";
                perch.since = time;
              }
            }
          } else {
            p.x = nudge(p.x, seatX, 165);
            p.y = rimY;
            const beat = (time - perch.since) % 12000;
            ledgePose = beat >= 6500 && beat < 8250 ? "ledge-breeze" : beat >= 2800 && beat < 4300 ? "ledge-peek" : "ledge-sit";
          }
          p.vx = p.vy = 0;
        }
      }
      const clearingPrompt = prompting && composerRect && overlapsHorizontally(composerRect, p.x);
      const clearX = clearingPrompt ? clamp(p.x + 18 < composerRect.left + composerRect.width / 2
        ? composerRect.left - kortiSize.width - 4 : composerRect.right + 4, leftEdge, maxX) : undefined;
      const destination = life.careAt === -1 ? careTarget : clearX ?? fidgetTarget;

      let walking = false;
      if (ledgePose) {
        // Ledge contact uses the composer geometry; normal gravity resumes on exit.
      } else if (activeDrag && moved) {
        const pointer = activeDrag.pointer;
        const velocity = sampleDrag(activeDrag, { ...pointer, time });
        p.x = clamp(pointer.x - activeDrag.offsetX, leftEdge, maxX);
        p.y = reduced ? floorY : clamp(pointer.y - activeDrag.offsetY, 0, floorY);
        p.vx = reduced ? 0 : velocity.vx;
        p.vy = reduced ? 0 : velocity.vy;
        p.theta = reduced ? 0 : clamp(-p.vx * .04, -28, 28);
        p.limbLag += (clamp(-p.vx * .025, -24, 24) - p.limbLag) * Math.min(1, dt * 10);
        p.limbLift += (clamp(p.vy * .016, -18, 18) - p.limbLift) * Math.min(1, dt * 8);
      } else if (mode === "Corner" || mode === "Quiet" || phase === "forge") {
        p.x = clearParkingSpot(maxX, maxX, obstacles);
        p.y = floorY;
        p.isGrounded = true;
        p.vx = p.vy = p.theta = 0;
        p.targetX = p.impact = null;
      } else if (reduced) {
        if (!open) p.x = clearParkingSpot(p.x, maxX, obstacles);
        p.y = floorY;
        p.isGrounded = true;
        p.vx = p.vy = p.theta = p.limbLag = p.limbLift = 0;
        p.targetX = p.impact = null;
        p.idleUntil = time + 1800;
      } else {
        p.theta *= Math.exp(-dt * 9);
        p.limbLag *= Math.exp(-dt * 8);
        p.limbLift *= Math.exp(-dt * 8);
        if (!activeDrag && !p.isGrounded) advanceFall(p, dt, time, floorY, maxX, spawnDust);
        if (p.isGrounded) {
          const livePose = time < reaction.current.until ? reaction.current.pose : "";
          const pointer = focus;
          const pointerOverKorti = pointer && pointer.x >= p.x && pointer.x <= p.x + kortiSize.width
            && pointer.y >= p.y && pointer.y <= p.y + kortiSize.height
            && !obstacles.some(rect => overlapsHorizontally(rect, p.x) && crossesFloor(rect, p.y) && pointer.y <= rect.bottom);
          const paused = activeDrag || open || phase === "boot" || phase === "login"
            || pointerOverKorti || node.matches(":focus-visible") || Boolean(morning) || rising || recovering || raisePalm || showingCare
            || livePose === "streaming" || livePose.startsWith("greet-") || livePose === "flinch"
            || (destination === undefined && (typing || standingRoutine || fidget || (resting && (idleFor < 12000 || seated))));
          if (paused) {
            if (Math.abs(p.vx) > 55) p.theta = -Math.sign(p.vx) * 7;
            p.vx = 0;
            p.idleUntil = Math.max(p.idleUntil, time + 240);
          } else if (destination !== undefined || time >= p.idleUntil) {
            if (destination !== undefined) p.targetX = destination;
            else p.targetX ??= patrolTarget(p.x, maxX, obstacles, mode === "Dock Prompt" && promptEdge !== undefined ? promptEdge + 8 : undefined);
            if (p.targetX !== null) {
              p.targetX = clamp(p.targetX, leftEdge, maxX);
              const distance = p.targetX - p.x;
              const direction = Math.sign(distance);
              const pacing = thinking || (reaction.current.pose === "thinking" && time < reaction.current.until);
              const speed = (pacing ? 35 : destination !== undefined ? 148 : period === "midday" ? 112 : 83) * (.72 + motionScale * .28);
              p.vx = direction * Math.min(speed, Math.sqrt(2 * 420 * Math.abs(distance)), Math.abs(p.vx) + 420 * dt);
              const travel = Math.min(Math.abs(distance), Math.abs(p.vx) * dt);
              p.x += direction * travel;
              p.stridePhase = (p.stridePhase + travel * .14) % (Math.PI * 2);
              walking = travel > 0;
              if (walking) p.facing += (direction - p.facing) * Math.min(1, dt * 15);
              if (Math.abs(distance) - travel < 1) {
                p.targetX = null;
                p.vx = 0;
                p.idleUntil = time + 3000 + Math.random() * 2000;
              }
            }
          }
        }
      }

      const overlap = obstacles.filter(rect => overlapsHorizontally(rect, p.x) && crossesFloor(rect, p.y));
      const underObstacle = !activeDrag && !ledgePose && overlap.length > 0;
      const cover = underObstacle ? Math.max(...overlap.map(rect => rect.bottom - p.y)) : 0;
      const duckAmount = underObstacle ? clamp(cover * .65, 0, 32) : 0;
      duck = reduced ? duckAmount : duck + (duckAmount - duck) * Math.min(1, dt * 16);

      const age = time - p.impactAt;
      if (lastImpact !== p.impactAt) {
        lastImpact = p.impactAt;
        blink(time, true);
      }
      if (p.isGrounded && life.jumped) {
        life.jumped = false;
        reaction.current = { pose: "success-clap", until: time + 820 };
      }
      if (time >= life.nextBlink) blink(time);
      const blinkAge = time - life.lastBlink;
      node.toggleAttribute("data-blink", !reduced && (blinkAge >= 0 && blinkAge < 95 || life.doubleBlink && blinkAge >= 150 && blinkAge < 235));
      const landing = p.impact && age < (p.impact === "land-heavy" ? heavyCrouch : 220) ? p.impact : null;
      const squash = landing === "land-heavy" ? (age < 140 ? 1 : Math.exp(-(age - 140) / 65) * Math.cos((age - 140) / 33)) : 0;
      const current = reaction.current;
      const reactionPose = time < current.until ? current.pose : "";
      const idleWave = p.isGrounded && !walking && !open && mode !== "Quiet" && Math.floor(time / 1100) % 17 === 8;
      const tired = recovering && p.isGrounded && !landing ? age < heavyCrouch + tiredRecovery ? "tired-recovery" : "dust-off" : "";
      const gesture = moved ? "held" : ledgePose || (reactionPose === "success-clap" ? reactionPose : landing) || tired || morning
        || reactionPose || (raisePalm ? "high-five-ready" : "") || (showingCare ? "hydration" : "") || chairPose
        || (sign ? "perk" : phase === "login" ? beatRef.current || "brand" : !p.isGrounded ? "airborne"
          : walking && clearingPrompt ? "army-crawl" : thinking ? "thinking" : keyboard ? "typing" : typing ? "composer-focus"
          : walking ? period === "midday" && !destination ? "midday-notes" : "walk"
          : fidget || standingRoutine || (idleWave ? "perk" : "idle"));
      if (node.dataset.pose !== gesture) node.dataset.pose = gesture;
      node.toggleAttribute("data-walking", walking);
      node.toggleAttribute("data-under-obstacle", underObstacle);
      node.toggleAttribute("data-grounded", p.isGrounded);
      node.toggleAttribute("data-still", reduced);
      node.toggleAttribute("data-seated", seated);
      node.toggleAttribute("data-idle-rest", resting && !seated && !walking);
      node.toggleAttribute("data-care", showingCare);
      node.toggleAttribute("data-chair-rising", rising);
      if (node.dataset.quiet !== String(mode === "Quiet")) node.dataset.quiet = String(mode === "Quiet");

      const sine = walking ? Math.sin(p.stridePhase) : 0;
      const cosine = walking ? Math.cos(p.stridePhase) : 0;
      const attendedPrompt = typing ? promptCenter : undefined;
      if (attendedPrompt !== undefined && !reduced && Math.abs(attendedPrompt - p.x - 18) > 3) {
        p.facing += (Math.sign(attendedPrompt - p.x - 18) - p.facing) * Math.min(1, dt * 12);
      }
      const attention = attendedPrompt !== undefined ? { x: attendedPrompt, y: floorY - 80 }
        : promptLook && time - promptLook.time < 1100 ? promptLook : focus;
      const lookX = reduced ? 0 : attention ? clamp((attention.x - p.x - 18) / 150, -.8, .8) : Math.sin(time / 1100) * .38;
      const lookY = reduced || !attention ? 0 : clamp((attention.y - p.y - 7) / 180, -.45, .45);
      const gazeEase = Math.min(1, dt * 13);
      gazeX += (lookX - gazeX) * gazeEase;
      gazeY += (lookY - gazeY) * gazeEase;
      const styles = node.style;
      styles.setProperty("--korti-gaze-x", `${gazeX * Math.sign(p.facing)}px`);
      styles.setProperty("--korti-gaze-y", `${gazeY}px`);
      styles.setProperty("--korti-head-angle", `${gazeX * 4}deg`);
      styles.setProperty("--korti-neck-angle", `${clamp((gazeX * 16 + gazeY * 9) * Math.sign(p.facing), -18, 18)}deg`);
      styles.setProperty("--korti-facing", String(p.facing));
      styles.setProperty("--korti-tilt", `${p.theta + 8 * squash}deg`);
      styles.setProperty("--korti-sway", `${!reduced && gesture === "idle" ? Math.sin(time / 840) * .7 * motionScale : 0}px`);
      styles.setProperty("--korti-bob", `${Math.abs(sine) * -2.5 * motionScale}px`);
      styles.setProperty("--korti-step", `${sine * 26 * motionScale}deg`);
      styles.setProperty("--korti-knee-left", `${Math.max(0, -cosine) * 34 * motionScale}deg`);
      styles.setProperty("--korti-knee-right", `${Math.max(0, cosine) * 34 * motionScale}deg`);
      styles.setProperty("--korti-elbow-flex", `${sine * 10 * motionScale}deg`);
      styles.setProperty("--korti-ankle-roll", `${walking ? cosine * 15 * motionScale : 0}deg`);
      styles.setProperty("--korti-hip-shift", `${reduced || walking || seated ? 0 : Math.sin(time / 1350) * 3.5 * motionScale}deg`);
      styles.setProperty("--korti-lag", `${p.limbLag * motionScale}deg`);
      styles.setProperty("--korti-lift", `${p.limbLift * motionScale}deg`);
      styles.setProperty("--korti-impact", String(squash));
      styles.setProperty("--korti-shadow-drop", `${floorY - p.y}px`);
      styles.setProperty("--korti-shadow-opacity", String(clamp(1 - (floorY - p.y) / 300, .14, 1)));
      styles.setProperty("--korti-duck", String(1 - duck / kortiSize.height));
      styles.setProperty("--korti-cover", `${clamp(cover, 0, kortiSize.height)}px`);
      styles.transform = `translate3d(${p.x}px,${p.y}px,0)`;
      if (open && (p.x !== oldX || p.y !== oldY)) placeDeck.current?.();
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      for (const event of [...activityEvents, "input"]) window.removeEventListener(event, activity, true);
      document.removeEventListener("focusin", promptFocus);
      for (const event of ["pointerdown", "focusin", "input"]) document.removeEventListener(event, leavePromptLedge, true);
      document.removeEventListener("visibilitychange", resetFrameTime);
      window.removeEventListener("kortexa-zero-token", pulse);
      window.removeEventListener("korti:reaction", react);
      window.removeEventListener("korti:beat", updateBeat);
    };
  }, [mode, open]);

  useEffect(() => {
    if (!open) return;
    const panel = deck.current, button = body.current;
    if (!panel || !button) return;
    const position = () => {
      const x = clamp(motion.current?.x ?? leftEdge, leftEdge, rightEdge());
      panel.style.left = `${clamp(x + (kortiSize.width - panel.offsetWidth) / 2, 8, innerWidth - panel.offsetWidth - 8)}px`;
      panel.style.top = `${Math.max(8, floor() - panel.offsetHeight - 10)}px`;
    };
    placeDeck.current = position;
    position();
    panel.querySelector("button")?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target) && !button.contains(event.target)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); setOpen(false); button.focus({ preventScroll: true }); }
    };
    const resize = new ResizeObserver(position);
    resize.observe(panel);
    addEventListener("resize", position);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key, true);
    return () => {
      placeDeck.current = undefined;
      resize.disconnect();
      removeEventListener("resize", position);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);

  function toggle() {
    kortiEvent("reaction", "brand");
    if (sound && typeof AudioContext !== "undefined") {
      try {
        const audio = new AudioContext();
        const tone = audio.createOscillator(), volume = audio.createGain();
        tone.frequency.value = 660; volume.gain.value = .028;
        tone.connect(volume).connect(audio.destination); tone.start(); tone.stop(audio.currentTime + .055);
        tone.onended = () => { void audio.close(); };
      } catch { /* Sound is optional. */ }
    }
    setOpen(value => !value);
  }

  function drop(event: ReactPointerEvent<HTMLButtonElement>) {
    const p = motion.current, active = drag.current;
    if (!p || !active || active.id !== event.pointerId) return;
    drag.current = undefined;
    suppressClick.current = active.moved;
    if (!active.moved) return;
    event.currentTarget.blur();
    const point = { x: event.clientX, y: event.clientY, time: performance.now() };
    const velocity = sampleDrag(active, point);
    const reduced = body.current?.hasAttribute("data-still");
    p.x = clamp(point.x - active.offsetX, leftEdge, rightEdge());
    p.y = reduced ? floor() : clamp(point.y - active.offsetY, 0, floor());
    p.vx = reduced ? 0 : velocity.vx;
    p.vy = reduced ? 0 : velocity.vy;
    p.isGrounded = Boolean(reduced);
    p.bounced = false;
    p.impact = p.targetX = null;
    p.idleUntil = point.time + 1800;
    const target = document.elementsFromPoint(event.clientX, event.clientY).find(el => !el.closest(".korti"));
    if (target?.closest(".prompt-composer,.forge-composer")) { setPayload("@ Skills"); kortiEvent("browse"); }
    else if (target?.closest("pre,.forge-source,.forge-diff")) { setPayload("AST Slice"); kortiEvent("drop-text", { kind: "code", text: (target.closest("pre")?.textContent ?? "").slice(0, 4000) }); }
    else if (target?.closest(".output-study-card,.chat-artifacts,.memory-chip")) { setPayload("Concept Card"); kortiEvent("drop-text", { kind: "note", text: target.closest(".output-study-card,.chat-artifacts,.memory-chip")?.textContent?.slice(0, 4000) }); }
  }

  const remaining = paused || Math.max(0, sprint - Math.max(clock, Date.now()));
  const sessionMood = clock - begin.current > 45 * 60_000 ? "Break Nudge" : snapshot.alias === "kortexa-coder" ? "Crunch / Debug" : "Flow State";
  const startSprint = (minutes: number) => { setPaused(0); setSprint(Date.now() + minutes * 60_000); };

  return createPortal(<>
    <button ref={body} type="button" className="korti" data-movement={mode} style={kortiSize} data-bank={Boolean(snapshot.bank) || undefined} data-personality={personality} data-tint={tints.indexOf(tint)}
      data-offline={snapshot.offline || undefined} aria-label="Skando companion" aria-expanded={open} onClick={event => {
        const wasDragged = suppressClick.current;
        suppressClick.current = false;
        if (wasDragged && event.detail !== 0) return;
        if (event.detail === 0) {
          window.clearTimeout(clickTimer.current);
          clickTimer.current = 0;
          toggle();
        } else if (clickTimer.current) {
          window.clearTimeout(clickTimer.current);
          clickTimer.current = 0;
          kortiEvent("reaction", "greeting");
        } else {
          clickTimer.current = window.setTimeout(() => {
            clickTimer.current = 0;
            toggle();
          }, 265);
        }
      }}
      onPointerDown={event => {
        const p = motion.current;
        if (event.button !== 0 || !event.isPrimary || !p || event.currentTarget.dataset.phase === "forge" || mode === "Corner" || mode === "Quiet") return;
        const point = { x: event.clientX, y: event.clientY, time: performance.now() };
        drag.current = {
          id: event.pointerId, start: point, pointer: point, samples: [point], moved: false,
          offsetX: point.x - p.x, offsetY: point.y - p.y,
        };
        suppressClick.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        const active = drag.current;
        if (!active || active.id !== event.pointerId) return;
        active.pointer = { x: event.clientX, y: event.clientY, time: performance.now() };
        active.moved ||= Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y) > 6;
        if (active.moved && motion.current) {
          window.clearTimeout(clickTimer.current);
          clickTimer.current = 0;
          lifecycle.current.jumped = false;
          motion.current.isGrounded = false;
          motion.current.impact = motion.current.targetX = null;
          motion.current.bounced = false;
        }
      }} onPointerUp={drop} onLostPointerCapture={event => {
        if (event.pointerId !== drag.current?.id) return;
        drag.current = undefined;
        if (motion.current) motion.current.vx = motion.current.vy = 0;
      }}
      onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file?.type.startsWith("image/")) { setPayload(file.name); kortiEvent("image", file); }
        else {
          const text = event.dataTransfer.getData("text/plain");
          if (text) { setPayload("Note"); kortiEvent("drop-text", { kind: "note", text: text.slice(0, 4000) }); }
        }
      }}>
      <span className="korti-shadow" aria-hidden="true" />
      <span className="korti-chair" aria-hidden="true" />
      <span className="korti-trail" aria-hidden="true" />
      <Mascot />
      <span className="korti-mug" aria-hidden="true" />
      <span className="korti-slate" aria-hidden="true" />
      <span className="korti-props" aria-hidden="true">
        <i className="korti-keyboard" /><i className="korti-clipboard" /><i className="korti-apple" />
        <i className="korti-glider" /><i className="korti-orb first" /><i className="korti-orb second" />
        <i className="korti-wristwatch" /><i className="korti-sigh" /><i className="korti-blanket" />
        <i className="korti-wrench" /><i className="korti-water" /><i className="korti-spark" />
      </span>
      <span className="korti-sleep-wisps" aria-hidden="true"><i>z</i><i>·</i><i>z</i></span>
      {payload && <span className="korti-payload">{payload}</span>}
    </button>
    {dust.map(burst => <span key={burst.id} className="korti-dust" aria-hidden="true" style={{ left: burst.x, top: burst.y }}>
      {burst.puffs.map((style, index) => <i key={index} style={style} />)}
    </span>)}
    {open && <section ref={deck} className="korti-deck" aria-label="Skando feature deck">
      <header><strong>Skando</strong><span>{sessionMood}</span><button type="button" onClick={() => { setOpen(false); body.current?.focus(); }}>Close</button></header>
      <details className="skando-actions">
        <summary>Skando’s actions</summary>
        <div className="korti-links">{Object.entries(skandoActions).map(([label, action]) =>
          <button key={action} type="button" onClick={() => kortiEvent("perform", action)}>{label}</button>)}</div>
      </details>
      <div className="korti-links">{triggers.map(tag => <button type="button" key={tag} onClick={() => { setOpen(false); kortiEvent("prefill", `@${tag} `); }}>@{tag}</button>)}</div>
      {!!snapshot.macros?.length && <div className="korti-links">{snapshot.macros.map(name => <button key={name} type="button" onClick={() => {
        setOpen(false); kortiEvent("prefill", `@macro run ${name}`);
      }}>{name}</button>)}</div>}
      <button type="button" onClick={() => { setOpen(false); kortiEvent("workflows"); }}>Saved workflows</button>
      <div className="korti-links">
        {[5, 10, 25].map(minutes => <button key={minutes} type="button" onClick={() => startSprint(minutes)}>{minutes}m {minutes === 5 ? "Reset" : "Sprint"}</button>)}
        {sprint > 0 && <button type="button" onClick={() => {
          if (paused) { setSprint(Date.now() + paused); setPaused(0); }
          else setPaused(remaining);
        }}>{paused ? "Resume" : "Pause"} · {Math.ceil(remaining / 1000)}s</button>}
      </div>
      <textarea aria-label="Skando scratchpad" placeholder="Scratchpad" value={scratch} onChange={event => setScratch(event.target.value)} />
      <div className="korti-links">
        <button type="button" disabled={!scratch.trim()} onClick={() => { kortiEvent("prefill", scratch); setOpen(false); }}>Send to prompt</button>
        <button type="button" onClick={() => { kortiEvent("handoff", { target: "canvas", text: scratch }); setOpen(false); }}>Split Canvas</button>
        <button type="button" onClick={() => { kortiEvent("handoff", { target: "forge", text: scratch }); setOpen(false); }}>Promote to Forge</button>
      </div>
      <p>{snapshot.saved?.toLocaleString() ?? "0"}t saved · Bank {snapshot.bank?.toLocaleString() ?? "0"} · {snapshot.engine ?? "Local 0t"}</p>
      <button type="button" onClick={() => { setOpen(false); window.dispatchEvent(new Event("open-voice-input")); }}>Skando Live Whisper</button>
      {compression !== undefined && <p>AST slice reduced source characters by {compression}%</p>}
      {snapshot.receipt && <p>Last receipt · {snapshot.receipt}</p>}
      {quiz && quiz.until > clock ? <form onSubmit={event => {
        event.preventDefault(); setQuiz({ ...quiz, n: quiz.n + 1, score: quiz.score + Number(Number(answer) === quiz.n * 3 + 4) }); setAnswer("");
      }}><label>{quiz.n} × 3 + 4<input value={answer} onChange={event => setAnswer(event.target.value)} inputMode="numeric" aria-label="Arcade answer" /></label><button type="submit">Check</button><span>Score {quiz.score}</span></form>
        : <button type="button" onClick={() => { setClock(Date.now()); setQuiz({ until: Date.now() + 30_000, score: 0, n: 2 }); }}>30s Arcade{quiz ? ` · ${quiz.score} correct` : " · 0t"}</button>}
      <LiquidGlassSlider label="Skando movement" options={options(modes)} value={mode} onChange={setMode} />
      <LiquidGlassSlider label="Skando personality" options={options(moods)} value={personality} onChange={setPersonality} />
      <LiquidGlassSlider label="Skando tint" options={options(tints)} value={tint} onChange={setTint} />
      <LiquidGlassSlider label="Skando sound" options={[{value:false,label:"Muted"},{value:true,label:"Glass clicks"}]} value={sound} onChange={setSound} />
    </section>}
  </>, document.body);
}
