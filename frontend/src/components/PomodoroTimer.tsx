import { useEffect, useState } from "react";

type TimerPhase = "focus" | "break";

interface TimerState {
  focusMinutes: number;
  breakMinutes: number;
  phase: TimerPhase;
  remainingMs: number;
  endAt: number | null;
  completedFocusSessions: number;
}

interface PomodoroTimerProps {
  storageKey: string;
  onClose: () => void;
}

const MINUTES_IN_MS = 60_000;

function createDefaultTimer(): TimerState {
  return {
    focusMinutes: 25,
    breakMinutes: 5,
    phase: "focus",
    remainingMs: 25 * MINUTES_IN_MS,
    endAt: null,
    completedFocusSessions: 0,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTimerState(raw: string | null): TimerState {
  if (!raw) return createDefaultTimer();
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error("Saved Pomodoro settings have an invalid format.");
  }
  const {
    focusMinutes,
    breakMinutes,
    phase,
    remainingMs,
    endAt,
    completedFocusSessions,
  } = parsed;
  if (
    typeof focusMinutes !== "number" ||
    !Number.isInteger(focusMinutes) ||
    focusMinutes < 1 ||
    focusMinutes > 120 ||
    typeof breakMinutes !== "number" ||
    !Number.isInteger(breakMinutes) ||
    breakMinutes < 1 ||
    breakMinutes > 60 ||
    (phase !== "focus" && phase !== "break") ||
    typeof remainingMs !== "number" ||
    !Number.isFinite(remainingMs) ||
    remainingMs < 0 ||
    (endAt !== null && (typeof endAt !== "number" || !Number.isFinite(endAt))) ||
    typeof completedFocusSessions !== "number" ||
    !Number.isInteger(completedFocusSessions) ||
    completedFocusSessions < 0
  ) {
    throw new Error("Saved Pomodoro settings have an invalid format.");
  }
  return {
    focusMinutes,
    breakMinutes,
    phase,
    remainingMs,
    endAt,
    completedFocusSessions,
  };
}

function durationFor(timer: TimerState, phase: TimerPhase): number {
  return (phase === "focus" ? timer.focusMinutes : timer.breakMinutes) * MINUTES_IN_MS;
}

function formatTime(milliseconds: number): string {
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function PomodoroTimer({ storageKey, onClose }: PomodoroTimerProps) {
  const [timer, setTimer] = useState<TimerState>(createDefaultTimer);
  const [now, setNow] = useState(Date.now);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    try {
      const saved = parseTimerState(localStorage.getItem(storageKey));
      if (saved.endAt !== null && saved.endAt <= Date.now()) {
        const nextPhase = saved.phase === "focus" ? "break" : "focus";
        const completedFocusSessions = saved.completedFocusSessions + (saved.phase === "focus" ? 1 : 0);
        setTimer({
          ...saved,
          phase: nextPhase,
          remainingMs: durationFor(saved, nextPhase),
          endAt: null,
          completedFocusSessions,
        });
        setStatus(saved.phase === "focus"
          ? "Your focus session finished while Kortexa was closed. Take a break when ready."
          : "Your break finished while Kortexa was closed. Start another focus session when ready.");
      } else {
        setTimer(saved);
      }
      setNow(Date.now());
      setStorageReady(true);
    } catch (loadError) {
      console.error("Could not load Pomodoro settings:", loadError);
      setStorageError(loadError instanceof Error ? loadError.message : "Could not load saved Pomodoro settings.");
    }
  }, [storageKey]);

  useEffect(() => {
    if (!storageReady) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(timer));
      setStorageError("");
    } catch (saveError) {
      console.error("Could not save Pomodoro settings:", saveError);
      setStorageError(saveError instanceof Error ? saveError.message : "Could not save Pomodoro settings in this browser.");
    }
  }, [storageKey, storageReady, timer]);

  useEffect(() => {
    if (timer.endAt === null) return;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [timer.endAt]);

  useEffect(() => {
    if (timer.endAt === null || timer.endAt > now) return;
    const completedPhase = timer.phase;
    const nextPhase: TimerPhase = completedPhase === "focus" ? "break" : "focus";
    setTimer(current => {
      if (current.endAt !== timer.endAt) return current;
      return {
        ...current,
        phase: nextPhase,
        remainingMs: durationFor(current, nextPhase),
        endAt: null,
        completedFocusSessions: current.completedFocusSessions + (completedPhase === "focus" ? 1 : 0),
      };
    });
    setStatus(completedPhase === "focus"
      ? "Focus session complete. Start your break when ready."
      : "Break complete. Start another focus session when ready.");
  }, [now, timer.breakMinutes, timer.endAt, timer.focusMinutes, timer.phase]);

  const remainingMs = timer.endAt === null
    ? timer.remainingMs
    : Math.max(0, timer.endAt - now);
  const phaseDuration = durationFor(timer, timer.phase);
  const progress = Math.min(1, Math.max(0, 1 - remainingMs / phaseDuration));

  const updateDuration = (phase: TimerPhase, rawValue: string) => {
    const value = Number(rawValue);
    const maximum = phase === "focus" ? 120 : 60;
    if (!Number.isInteger(value) || value < 1 || value > maximum) {
      setError(`Choose a whole number from 1 to ${maximum} minutes.`);
      return;
    }
    if (timer.endAt !== null) return;
    setTimer(current => ({
      ...current,
      ...(phase === "focus" ? { focusMinutes: value } : { breakMinutes: value }),
      ...(current.phase === phase ? { remainingMs: value * MINUTES_IN_MS } : {}),
    }));
    setError("");
    setStatus("");
  };

  const startTimer = () => {
    if (!storageReady || timer.endAt !== null) return;
    const currentRemaining = timer.remainingMs > 0 ? timer.remainingMs : phaseDuration;
    setTimer(current => ({
      ...current,
      remainingMs: currentRemaining,
      endAt: Date.now() + currentRemaining,
    }));
    setNow(Date.now());
    setError("");
    setStatus(`${timer.phase === "focus" ? "Focus" : "Break"} timer started.`);
  };

  const pauseTimer = () => {
    if (timer.endAt === null) return;
    const left = Math.max(0, timer.endAt - Date.now());
    if (left === 0) {
      setNow(Date.now());
      return;
    }
    setTimer(current => ({ ...current, endAt: null, remainingMs: left }));
    setStatus("Timer paused.");
  };

  const resetTimer = () => {
    setTimer(current => ({
      ...current,
      endAt: null,
      remainingMs: durationFor(current, current.phase),
    }));
    setStatus(`${timer.phase === "focus" ? "Focus" : "Break"} timer reset.`);
    setError("");
  };

  const resetInvalidStorage = () => {
    try {
      localStorage.removeItem(storageKey);
      setTimer(createDefaultTimer());
      setStorageError("");
      setStorageReady(true);
      setStatus("Invalid saved settings cleared.");
    } catch (resetError) {
      console.error("Could not clear invalid Pomodoro settings:", resetError);
      setStorageError(resetError instanceof Error ? resetError.message : "Could not clear saved Pomodoro settings.");
    }
  };

  const isRunning = timer.endAt !== null && timer.endAt > now;

  return (
    <div
      className="pomodoro-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="pomodoro-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pomodoro-title"
      >
        <header className="pomodoro-header">
          <div>
            <span className="eyebrow">STUDY &amp; PRODUCTIVITY</span>
            <h2 id="pomodoro-title">Pomodoro Focus Timer</h2>
            <p>Work in a focused block, then take a short break.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Pomodoro Timer">×</button>
        </header>

        <div className="pomodoro-content">
          <div className="pomodoro-clock">
            <div
              className="pomodoro-ring"
              role="timer"
              aria-label={`${timer.phase === "focus" ? "Focus" : "Break"} timer: ${formatTime(remainingMs)}`}
              style={{ background: `conic-gradient(var(--accent, #635bff) ${progress * 360}deg, var(--border-subtle) 0deg)` }}
            >
              <div className="pomodoro-clock-face">
                <span className="pomodoro-phase">{timer.phase === "focus" ? "FOCUS" : "BREAK"}</span>
                <strong>{formatTime(remainingMs)}</strong>
                <span>{isRunning ? "In progress" : "Ready when you are"}</span>
              </div>
            </div>
            <div className="pomodoro-session-count" aria-live="polite">
              <strong>{timer.completedFocusSessions}</strong>
              <span>focus sessions completed</span>
            </div>
          </div>

          <div className="pomodoro-controls">
            <label>
              <span>Focus minutes</span>
              <input
                type="number"
                min="1"
                max="120"
                step="1"
                value={timer.focusMinutes}
                onChange={event => updateDuration("focus", event.target.value)}
                disabled={isRunning || !storageReady}
              />
            </label>
            <label>
              <span>Break minutes</span>
              <input
                type="number"
                min="1"
                max="60"
                step="1"
                value={timer.breakMinutes}
                onChange={event => updateDuration("break", event.target.value)}
                disabled={isRunning || !storageReady}
              />
            </label>
          </div>

          <div className="pomodoro-actions">
            {isRunning ? (
              <button type="button" className="pomodoro-primary" onClick={pauseTimer}>Pause</button>
            ) : (
              <button type="button" className="pomodoro-primary" onClick={startTimer} disabled={!storageReady}>
                {timer.remainingMs < phaseDuration ? "Resume" : `Start ${timer.phase}`}
              </button>
            )}
            <button type="button" className="pomodoro-secondary" onClick={resetTimer} disabled={!storageReady}>Reset phase</button>
          </div>

          {!storageReady && !storageError && <p className="pomodoro-muted" role="status">Loading saved timer…</p>}
          {storageError && (
            <div className="pomodoro-error" role="alert">
              <p>{storageError}</p>
              {!storageReady && <button type="button" className="pomodoro-secondary" onClick={resetInvalidStorage}>Clear invalid saved timer</button>}
            </div>
          )}
          {error && <p className="pomodoro-error" role="alert">{error}</p>}
          {status && <p className="pomodoro-status" role="status">{status}</p>}
          <p className="pomodoro-note">
            Settings and timer state are saved in this browser. The timer uses your device clock and makes no sound; if it finishes while Kortexa is closed, you’ll see the completed phase when you return.
          </p>
        </div>
      </section>
    </div>
  );
}
