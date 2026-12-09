import { LiquidGlassToggle } from "./ui/LiquidGlassSlider";
import { useEffect, useMemo, useState } from "react";
import { offerUndo } from "../lib/undo";

interface Habit {
  id: string;
  name: string;
  completedDates: string[];
}

interface HabitTrackerProps {
  storageKey: string;
  onClose: () => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function lastSevenDays(): Date[] {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Array.from({ length: 7 }, (_value, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    return date;
  });
}

function parseHabits(raw: string | null): Habit[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved habits have an invalid format.");
  return parsed.map((habit, index) => {
    if (
      !isRecord(habit) ||
      typeof habit.id !== "string" ||
      typeof habit.name !== "string" ||
      !Array.isArray(habit.completedDates)
    ) {
      throw new Error(`Saved habit ${index + 1} is invalid.`);
    }
    const completedDates: string[] = [];
    for (const date of habit.completedDates) {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error(`Saved habit ${index + 1} is invalid.`);
      }
      completedDates.push(date);
    }
    return {
      id: habit.id,
      name: habit.name,
      completedDates: [...new Set(completedDates)],
    };
  });
}

function currentStreak(habit: Habit): number {
  const completed = new Set(habit.completedDates);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  if (!completed.has(dateKey(today))) today.setDate(today.getDate() - 1);
  let streak = 0;
  while (completed.has(dateKey(today)) && streak < 3660) {
    streak += 1;
    today.setDate(today.getDate() - 1);
  }
  return streak;
}

export function HabitTracker({ storageKey, onClose }: HabitTrackerProps) {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const week = useMemo(lastSevenDays, []);
  const today = dateKey(new Date());
  const completedToday = habits.filter(habit => habit.completedDates.includes(today)).length;

  useEffect(() => {
    try {
      setHabits(parseHabits(localStorage.getItem(storageKey)));
      setStorageReady(true);
    } catch (loadError) {
      console.error("Could not load saved habits:", loadError);
      setStorageError(loadError instanceof Error ? loadError.message : "Could not load saved habits.");
    }
  }, [storageKey]);

  useEffect(() => {
    if (!storageReady) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(habits));
      setStorageError("");
    } catch (saveError) {
      console.error("Could not save habits:", saveError);
      setStorageError(saveError instanceof Error ? saveError.message : "Could not save habits in this browser.");
    }
  }, [habits, storageKey, storageReady]);

  const addHabit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a name for the habit.");
      return;
    }
    if (habits.some(habit => habit.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase())) {
      setError("That habit is already on your list.");
      return;
    }
    const previous = habits;
    setHabits(current => [...current, { id: crypto.randomUUID(), name: trimmed, completedDates: [] }]);
    offerUndo("Habit added", () => setHabits(previous));
    setName("");
    setError("");
    setStatus("Habit added. Mark each day you complete it.");
  };

  const toggleDate = (habitId: string, dayKey: string) => {
    const previous = habits;
    setHabits(current => current.map(habit => {
      if (habit.id !== habitId) return habit;
      const completed = new Set(habit.completedDates);
      if (completed.has(dayKey)) completed.delete(dayKey);
      else completed.add(dayKey);
      return { ...habit, completedDates: [...completed].sort() };
    }));
    offerUndo("Habit history updated", () => setHabits(previous));
    setStatus("Habit history updated.");
  };

  const removeHabit = (habitId: string) => {
    const previous = habits;
    setHabits(current => current.filter(habit => habit.id !== habitId));
    offerUndo("Habit removed", () => setHabits(previous));
    setStatus("Habit removed.");
  };

  const clearSavedHabits = () => {
    try {
      const previous = habits;
      localStorage.removeItem(storageKey);
      setHabits([]);
      offerUndo("Saved habits cleared", () => { localStorage.setItem(storageKey, JSON.stringify(previous)); setHabits(previous); });
      setStorageReady(true);
      setStorageError("");
      setStatus("Saved habits cleared.");
    } catch (clearError) {
      console.error("Could not clear saved habits:", clearError);
      setStorageError(clearError instanceof Error ? clearError.message : "Could not clear saved habits.");
    }
  };

  return (
    <div className="habit-tracker-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="habit-tracker-panel" role="dialog" aria-modal="true" aria-labelledby="habit-tracker-title">
        <header className="habit-tracker-header">
          <div>
            <span className="eyebrow">STUDY &amp; PRODUCTIVITY</span>
            <h2 id="habit-tracker-title">Habit Tracker</h2>
            <p>Build consistency with a simple daily check-in and streak view.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Habit Tracker">×</button>
        </header>
        <div className="habit-tracker-content">
          <div className="habit-tracker-summary"><strong>{completedToday}/{habits.length}</strong><span>habits completed today</span></div>
          <form className="habit-tracker-form" onSubmit={addHabit}>
            <label>
              <span>New habit</span>
              <input value={name} onChange={event => setName(event.target.value)} maxLength={80} placeholder="e.g. Read for 20 minutes" disabled={!storageReady} />
            </label>
            <button type="submit" disabled={!storageReady}>Add habit</button>
          </form>
          {error && <p className="habit-tracker-error" role="alert">{error}</p>}
          {storageError && (
            <div className="habit-tracker-error" role="alert">
              <p>{storageError}</p>
              <button type="button" className="habit-tracker-quiet" onClick={clearSavedHabits}>Clear saved habits</button>
            </div>
          )}
          {status && <p className="habit-tracker-status" role="status">{status}</p>}
          {habits.length === 0 ? (
            <p className="habit-tracker-empty">Add a habit to begin tracking your week.</p>
          ) : (
            <div className="habit-tracker-list">
              {habits.map(habit => (
                <article className="habit-tracker-card" key={habit.id}>
                  <div className="habit-tracker-card-head">
                    <div><h3>{habit.name}</h3><span>{currentStreak(habit)} day streak</span></div>
                    <button type="button" onClick={() => removeHabit(habit.id)} aria-label={`Remove ${habit.name}`}>×</button>
                  </div>
                  <div className="habit-tracker-week">
                    {week.map(day => {
                      const key = dateKey(day);
                      const done = habit.completedDates.includes(key);
                      return (
                        <div key={key} className={done ? "is-done" : ""}>
                          <span>{day.toLocaleDateString(undefined, { weekday: "short" })} {day.getDate()}</span>
                          <LiquidGlassToggle label={`${habit.name}, ${day.toLocaleDateString()}`} value={done} onChange={() => toggleDate(habit.id, key)} />
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          )}
          {!storageReady && !storageError && <p className="habit-tracker-status" role="status">Loading saved habits…</p>}
          <p className="habit-tracker-note">Habit names and completion history are saved locally in this browser and scoped to your account.</p>
        </div>
      </section>
    </div>
  );
}
