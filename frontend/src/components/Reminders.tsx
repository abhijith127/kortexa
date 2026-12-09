import { useEffect, useRef, useState } from "react";
import { offerUndo } from "../lib/undo";

interface Reminder {
  id: string;
  title: string;
  notes: string;
  dueAt: string;
  completedAt: string | null;
  alertedAt: string | null;
}

interface RemindersProps {
  storageKey: string;
  onClose: () => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseReminders(raw: string | null): Reminder[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved reminders have an invalid format.");

  return parsed.map((item, index) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.title !== "string" ||
      typeof item.notes !== "string" ||
      typeof item.dueAt !== "string" ||
      !Number.isFinite(Date.parse(item.dueAt)) ||
      (item.completedAt !== null && typeof item.completedAt !== "string") ||
      (item.alertedAt !== null && typeof item.alertedAt !== "string")
    ) {
      throw new Error(`Saved reminder ${index + 1} is invalid.`);
    }
    return {
      id: item.id,
      title: item.title,
      notes: item.notes,
      dueAt: item.dueAt,
      completedAt: item.completedAt,
      alertedAt: item.alertedAt,
    };
  });
}

function readNotificationPermission(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

export function Reminders({ storageKey, onClose }: RemindersProps) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [notificationPermission, setNotificationPermission] = useState(readNotificationPermission);
  const remindersRef = useRef<Reminder[]>([]);
  const alertedIdsRef = useRef(new Set<string>());

  useEffect(() => {
    try {
      const loaded = parseReminders(localStorage.getItem(storageKey));
      setReminders(loaded);
      remindersRef.current = loaded;
      setStorageReady(true);
    } catch (loadError) {
      console.error("Could not load saved reminders:", loadError);
      setStorageError(loadError instanceof Error ? loadError.message : "Could not load saved reminders.");
    }
  }, [storageKey]);

  useEffect(() => {
    remindersRef.current = reminders;
  }, [reminders]);

  const persist = (nextReminders: Reminder[]) => {
    if (!storageReady) return false;
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextReminders));
      setReminders(nextReminders);
      remindersRef.current = nextReminders;
      window.dispatchEvent(new Event("kortexa-student-context-changed"));
      setStorageError("");
      return true;
    } catch (saveError) {
      console.error("Could not save reminders:", saveError);
      setStorageError(saveError instanceof Error ? saveError.message : "Could not save reminders in this browser.");
      return false;
    }
  };

  useEffect(() => {
    if (!storageReady) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const dueReminders = remindersRef.current.filter(reminder =>
        !reminder.completedAt &&
        !reminder.alertedAt &&
        !alertedIdsRef.current.has(reminder.id) &&
        Date.parse(reminder.dueAt) <= now,
      );
      if (dueReminders.length === 0) return;

      const alertedAt = new Date(now).toISOString();
      for (const reminder of dueReminders) {
        alertedIdsRef.current.add(reminder.id);
        if (notificationPermission === "granted" && typeof Notification !== "undefined") {
          try {
            new Notification(reminder.title, {
              body: reminder.notes || "Your reminder is due.",
              tag: `kortexa-reminder-${reminder.id}`,
            });
          } catch (notificationError) {
            console.error("Could not show browser reminder notification:", notificationError);
            setError("A browser notification could not be shown. The reminder is still available here.");
          }
        }
      }

      const dueIds = new Set(dueReminders.map(reminder => reminder.id));
      const nextReminders = remindersRef.current.map(reminder =>
        dueIds.has(reminder.id) ? { ...reminder, alertedAt } : reminder,
      );
      if (persist(nextReminders)) {
        setStatus(`${dueReminders.length} reminder${dueReminders.length === 1 ? "" : "s"} due now.`);
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [notificationPermission, storageReady, storageKey]);

  const addReminder = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const dueDate = new Date(dueAt);
    if (!title.trim()) {
      setError("Enter a reminder title.");
      setStatus("");
      return;
    }
    if (!dueAt || !Number.isFinite(dueDate.getTime())) {
      setError("Choose a valid date and time.");
      setStatus("");
      return;
    }
    if (dueDate.getTime() <= Date.now()) {
      setError("Choose a date and time in the future.");
      setStatus("");
      return;
    }

    const reminder: Reminder = {
      id: crypto.randomUUID(),
      title: title.trim(),
      notes: notes.trim(),
      dueAt: dueDate.toISOString(),
      completedAt: null,
      alertedAt: null,
    };
    const previous = reminders;
    if (persist([...reminders, reminder])) {
      offerUndo("Reminder saved", () => { persist(previous); });
      setTitle("");
      setNotes("");
      setDueAt("");
      setError("");
      setStatus("Reminder saved in this browser.");
    }
  };

  const toggleComplete = (reminder: Reminder) => {
    const completedAt = reminder.completedAt ? null : new Date().toISOString();
    const nextReminders = reminders.map(item =>
      item.id === reminder.id ? { ...item, completedAt } : item,
    );
    if (persist(nextReminders)) {
      offerUndo("Reminder updated", () => { persist(reminders); });
      setError("");
      setStatus(completedAt ? "Reminder marked complete." : "Reminder marked active.");
    }
  };

  const deleteReminder = (reminderId: string) => {
    const previous = reminders;
    const nextReminders = reminders.filter(reminder => reminder.id !== reminderId);
    if (persist(nextReminders)) {
      offerUndo("Reminder deleted", () => { persist(previous); });
      alertedIdsRef.current.delete(reminderId);
      setError("");
      setStatus("Reminder deleted.");
    }
  };

  const enableNotifications = async () => {
    if (typeof Notification === "undefined") {
      setError("This browser does not support desktop notifications. In-app reminders still work while Kortexa is open.");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      setError("");
      setStatus(permission === "granted"
        ? "Browser notifications enabled for reminders."
        : "Browser notifications were not enabled. Due reminders will remain visible in Kortexa.");
    } catch (permissionError) {
      console.error("Could not request notification permission:", permissionError);
      setError("Could not request browser notification permission.");
    }
  };

  const resetInvalidStorage = () => {
    try {
      const previous = localStorage.getItem(storageKey);
      localStorage.removeItem(storageKey);
      setReminders([]);
      if (previous) offerUndo("Saved reminders cleared", () => { localStorage.setItem(storageKey, previous); const restored = parseReminders(previous); setReminders(restored); remindersRef.current = restored; });
      remindersRef.current = [];
      alertedIdsRef.current.clear();
      setStorageError("");
      setStorageReady(true);
      setStatus("Invalid saved reminders cleared.");
    } catch (resetError) {
      console.error("Could not clear invalid reminders:", resetError);
      setStorageError(resetError instanceof Error ? resetError.message : "Could not clear saved reminders.");
    }
  };

  const sortedReminders = [...reminders].sort((left, right) =>
    Date.parse(left.dueAt) - Date.parse(right.dueAt),
  );
  const dueCount = reminders.filter(reminder =>
    !reminder.completedAt && Date.parse(reminder.dueAt) <= Date.now(),
  ).length;

  return (
    <div
      className="reminders-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="reminders-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reminders-title"
      >
        <header className="reminders-header">
          <div>
            <span className="eyebrow">AUTOMATION &amp; TOOLS</span>
            <h2 id="reminders-title">Reminders</h2>
            <p>Schedule local reminders and keep track of what is due.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Reminders">×</button>
        </header>

        <div className="reminders-content">
          <form className="reminders-add-form" onSubmit={addReminder}>
            <h3>Add a reminder</h3>
            <label>
              <span>What should you remember?</span>
              <input value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="Pay the electricity bill" required />
            </label>
            <label>
              <span>Date and time</span>
              <input type="datetime-local" value={dueAt} onChange={event => setDueAt(event.target.value)} required />
            </label>
            <label>
              <span>Notes (optional)</span>
              <textarea value={notes} onChange={event => setNotes(event.target.value)} maxLength={500} rows={2} placeholder="Add any useful details" />
            </label>
            <button type="submit" className="attendance-save-button" disabled={!storageReady}>Save reminder</button>
          </form>

          <section className="reminders-list-section" aria-label="Saved reminders">
            <div className="reminders-list-heading">
              <h3>Saved reminders <span>{reminders.length}</span></h3>
              <div>
                {notificationPermission === "default" && (
                  <button type="button" className="reminders-secondary" onClick={() => void enableNotifications()}>
                    Enable browser notifications
                  </button>
                )}
                {notificationPermission === "denied" && <span className="reminders-muted">Browser notifications are blocked</span>}
              </div>
            </div>

            {!storageReady && !storageError && <p className="reminders-muted" role="status">Loading reminders…</p>}
            {storageReady && reminders.length === 0 && <p className="reminders-muted">No reminders yet.</p>}
            {dueCount > 0 && <p className="reminders-due-banner" role="status">{dueCount} reminder{dueCount === 1 ? "" : "s"} due now.</p>}

            {sortedReminders.length > 0 && (
              <ul className="reminders-list">
                {sortedReminders.map(reminder => {
                  const isDue = !reminder.completedAt && Date.parse(reminder.dueAt) <= Date.now();
                  return (
                    <li key={reminder.id} className={`${reminder.completedAt ? "completed" : ""} ${isDue ? "due" : ""}`}>
                      <div className="reminder-copy">
                        <strong>{reminder.title}</strong>
                        <time dateTime={reminder.dueAt}>{new Date(reminder.dueAt).toLocaleString()}</time>
                        {reminder.notes && <p>{reminder.notes}</p>}
                        {isDue && <span className="reminder-due-label">Due</span>}
                        {reminder.completedAt && <span className="reminder-complete-label">Completed</span>}
                      </div>
                      <div className="reminder-actions">
                        <button type="button" onClick={() => toggleComplete(reminder)}>
                          {reminder.completedAt ? "Reopen" : "Complete"}
                        </button>
                        <button type="button" onClick={() => deleteReminder(reminder.id)} aria-label={`Delete ${reminder.title}`}>Delete</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {storageError && (
            <div className="reminders-error" role="alert">
              <p>{storageError}</p>
              {!storageReady && <button type="button" className="reminders-secondary" onClick={resetInvalidStorage}>Clear invalid saved reminders</button>}
            </div>
          )}
          {error && <p className="reminders-error" role="alert">{error}</p>}
          {status && <p className="reminders-status" role="status">{status}</p>}
          <p className="reminders-note">
            Reminders are stored only in this browser. In-app alerts require Kortexa to remain open; desktop notifications are optional and require browser permission.
          </p>
        </div>
      </section>
    </div>
  );
}
