import { LiquidGlassToggle } from "./ui/LiquidGlassSlider";
import { useEffect, useMemo, useState } from "react";
import { offerUndo } from "../lib/undo";

interface StudyTask {
  id: string;
  title: string;
  subject: string;
  dueDate: string;
  minutes: number;
  completed: boolean;
}

interface StudyPlannerProps {
  storageKey: string;
  onClose: () => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function todayKey(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseTasks(raw: string | null): StudyTask[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved study plan has an invalid format.");
  return parsed.map((task, index) => {
    if (
      !isRecord(task) ||
      typeof task.id !== "string" ||
      typeof task.title !== "string" ||
      typeof task.subject !== "string" ||
      typeof task.dueDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate) ||
      typeof task.minutes !== "number" ||
      !Number.isInteger(task.minutes) ||
      task.minutes < 5 ||
      task.minutes > 600 ||
      typeof task.completed !== "boolean"
    ) {
      throw new Error(`Saved study task ${index + 1} is invalid.`);
    }
    return {
      id: task.id,
      title: task.title,
      subject: task.subject,
      dueDate: task.dueDate,
      minutes: task.minutes,
      completed: task.completed,
    };
  });
}

function dueLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const due = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return `Overdue by ${Math.abs(days)} day${days === -1 ? "" : "s"}`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${days} days`;
}

function formatStudyTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours === 0) return `${remainingMinutes}m`;
  if (remainingMinutes === 0) return `${hours}h`;
  return `${hours}h ${remainingMinutes}m`;
}

export function StudyPlanner({ storageKey, onClose }: StudyPlannerProps) {
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [dueDate, setDueDate] = useState(todayKey);
  const [minutes, setMinutes] = useState("45");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    try {
      setTasks(parseTasks(localStorage.getItem(storageKey)));
      setStorageReady(true);
    } catch (loadError) {
      console.error("Could not load the saved study plan:", loadError);
      setStorageError(loadError instanceof Error ? loadError.message : "Could not load the saved study plan.");
    }
  }, [storageKey]);

  useEffect(() => {
    if (!storageReady) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(tasks));
      window.dispatchEvent(new Event("kortexa-student-context-changed"));
      setStorageError("");
    } catch (saveError) {
      console.error("Could not save the study plan:", saveError);
      setStorageError(saveError instanceof Error ? saveError.message : "Could not save the study plan in this browser.");
    }
  }, [storageKey, storageReady, tasks]);

  const orderedTasks = useMemo(
    () => [...tasks].sort((a, b) =>
      Number(a.completed) - Number(b.completed) ||
      a.dueDate.localeCompare(b.dueDate) ||
      a.title.localeCompare(b.title),
    ),
    [tasks],
  );
  const completedCount = tasks.filter(task => task.completed).length;
  const totalMinutes = tasks.filter(task => !task.completed).reduce((sum, task) => sum + task.minutes, 0);

  const addTask = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const estimate = Number(minutes);
    if (!title.trim()) {
      setError("Enter a task or topic to study.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !Number.isFinite(Date.parse(`${dueDate}T00:00:00`))) {
      setError("Choose a valid due date.");
      return;
    }
    if (!Number.isInteger(estimate) || estimate < 5 || estimate > 600) {
      setError("Study time must be between 5 and 600 minutes.");
      return;
    }
    const newTask: StudyTask = {
      id: crypto.randomUUID(),
      title: title.trim(),
      subject: subject.trim(),
      dueDate,
      minutes: estimate,
      completed: false,
    };
    const previous = tasks;
    setTasks(current => [...current, newTask]);
    offerUndo("Study task added", () => setTasks(previous));
    setTitle("");
    setSubject("");
    setMinutes("45");
    setError("");
    setStatus("Study task added to your plan.");
  };

  const toggleTask = (id: string) => {
    const previous = tasks;
    setTasks(current => current.map(task => task.id === id ? { ...task, completed: !task.completed } : task));
    offerUndo("Study plan updated", () => setTasks(previous));
    setStatus("Study plan updated.");
  };

  const removeTask = (id: string) => {
    const previous = tasks;
    setTasks(current => current.filter(task => task.id !== id));
    offerUndo("Study task removed", () => setTasks(previous));
    setStatus("Task removed from your plan.");
  };

  const clearSavedPlan = () => {
    try {
      const previous = tasks;
      localStorage.removeItem(storageKey);
      setTasks([]);
      offerUndo("Study plan cleared", () => { localStorage.setItem(storageKey, JSON.stringify(previous)); setTasks(previous); });
      setStorageReady(true);
      setStorageError("");
      setStatus("Saved plan cleared.");
    } catch (clearError) {
      console.error("Could not clear the saved study plan:", clearError);
      setStorageError(clearError instanceof Error ? clearError.message : "Could not clear the saved study plan.");
    }
  };

  return (
    <div className="study-planner-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="study-planner-panel" role="dialog" aria-modal="true" aria-labelledby="study-planner-title">
        <header className="study-planner-header">
          <div>
            <span className="eyebrow">STUDY &amp; PRODUCTIVITY</span>
            <h2 id="study-planner-title">Study Planner</h2>
            <p>Turn upcoming coursework into a clear, manageable study plan.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Study Planner">×</button>
        </header>

        <div className="study-planner-content">
          <div className="study-planner-summary">
            <div><strong>{completedCount}/{tasks.length}</strong><span>tasks complete</span></div>
            <div><strong>{formatStudyTime(totalMinutes)}</strong><span>planned study time left</span></div>
          </div>

          <form className="study-planner-form" onSubmit={addTask}>
            <label className="study-planner-wide">
              <span>Task or topic</span>
              <input value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Revise integration techniques" disabled={!storageReady} />
            </label>
            <label>
              <span>Subject (optional)</span>
              <input value={subject} onChange={event => setSubject(event.target.value)} maxLength={60} placeholder="e.g. Mathematics" disabled={!storageReady} />
            </label>
            <label>
              <span>Due date</span>
              <input type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} disabled={!storageReady} />
            </label>
            <label>
              <span>Study minutes</span>
              <input type="number" min="5" max="600" step="5" value={minutes} onChange={event => setMinutes(event.target.value)} disabled={!storageReady} />
            </label>
            <button type="submit" className="study-planner-add" disabled={!storageReady}>Add to plan</button>
          </form>

          {error && <p className="study-planner-error" role="alert">{error}</p>}
          {storageError && (
            <div className="study-planner-error" role="alert">
              <p>{storageError}</p>
              <button type="button" className="study-planner-quiet" onClick={clearSavedPlan}>Clear saved plan</button>
            </div>
          )}
          {status && <p className="study-planner-status" role="status">{status}</p>}

          <section className="study-planner-task-section" aria-label="Planned study tasks">
            <h3>Your plan</h3>
            {orderedTasks.length === 0 ? (
              <p className="study-planner-empty">No tasks yet. Add one above to get started.</p>
            ) : (
              <ul className="study-planner-list">
                {orderedTasks.map(task => (
                  <li key={task.id} className={task.completed ? "is-complete" : ""}>
                    <label className="study-planner-check">
                      <LiquidGlassToggle value={task.completed} onChange={() => toggleTask(task.id)} label="Task completed" />
                      <span className="study-planner-task-copy">
                        <strong>{task.title}</strong>
                        <small>{task.subject || "General"} · {task.minutes} min · {dueLabel(task.dueDate)}</small>
                      </span>
                    </label>
                    <button type="button" className="study-planner-remove" onClick={() => removeTask(task.id)} aria-label={`Remove ${task.title}`}>×</button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {!storageReady && !storageError && <p className="study-planner-status" role="status">Loading saved plan…</p>}
          <p className="study-planner-note">Your study plan is saved locally in this browser and scoped to your account.</p>
        </div>
      </section>
    </div>
  );
}
