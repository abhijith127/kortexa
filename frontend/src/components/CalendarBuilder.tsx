import { useState } from "react";
import { buildIcsCalendar, type IcsEvent } from "./icsCalendar";

interface CalendarBuilderProps {
  onClose: () => void;
}

export function CalendarBuilder({ onClose }: CalendarBuilderProps) {
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [events, setEvents] = useState<IcsEvent[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const addEvent = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const startTime = new Date(start).getTime();
    const endTime = new Date(end).getTime();
    if (!title.trim() || !Number.isFinite(startTime) || !Number.isFinite(endTime)) {
      setError("Enter an event title and valid start and end times.");
      return;
    }
    if (endTime <= startTime) {
      setError("The event end time must be after its start time.");
      return;
    }

    setEvents(current => [...current, {
      id: crypto.randomUUID(),
      title: title.trim(),
      start,
      end,
      location: location.trim(),
      description: description.trim(),
    }]);
    setTitle("");
    setStart("");
    setEnd("");
    setLocation("");
    setDescription("");
    setError("");
    setStatus("Event added to this calendar.");
  };

  const downloadCalendar = () => {
    try {
      const content = buildIcsCalendar(events);
      const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "kortexa-calendar.ics";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setError("");
      setStatus(`Downloaded a calendar with ${events.length} event${events.length === 1 ? "" : "s"}.`);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Could not create the calendar file.");
      setStatus("");
    }
  };

  const removeEvent = (id: string) => {
    setEvents(current => current.filter(calendarEvent => calendarEvent.id !== id));
    setError("");
    setStatus("Event removed.");
  };

  return (
    <div
      className="calendar-builder-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="calendar-builder-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-builder-title"
      >
        <header className="calendar-builder-header">
          <div>
            <span className="eyebrow">AUTOMATION &amp; TOOLS</span>
            <h2 id="calendar-builder-title">.ics Calendar</h2>
            <p>Create one or more events and download a calendar file for your calendar app.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Calendar Builder">×</button>
        </header>

        <div className="calendar-builder-content">
          <form className="calendar-builder-section" onSubmit={addEvent}>
            <h3>Add an event</h3>
            <label>
              <span>Event title</span>
              <input value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="Appointment, class, trip…" required />
            </label>
            <div className="calendar-builder-times">
              <label>
                <span>Start</span>
                <input type="datetime-local" value={start} onChange={event => setStart(event.target.value)} required />
              </label>
              <label>
                <span>End</span>
                <input type="datetime-local" value={end} onChange={event => setEnd(event.target.value)} required />
              </label>
            </div>
            <label>
              <span>Location (optional)</span>
              <input value={location} onChange={event => setLocation(event.target.value)} maxLength={200} placeholder="Address or meeting link" />
            </label>
            <label>
              <span>Notes (optional)</span>
              <textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={2000} rows={3} placeholder="Details or reminders" />
            </label>
            <button type="submit" className="attendance-save-button">Add event</button>
          </form>

          <section className="calendar-builder-section" aria-labelledby="calendar-events-title">
            <div className="calendar-builder-list-heading">
              <h3 id="calendar-events-title">Calendar events</h3>
              <span>{events.length} added</span>
            </div>
            {events.length === 0 ? (
              <p className="calendar-builder-muted">Add an event to build your calendar file.</p>
            ) : (
              <ul className="calendar-builder-events">
                {events.map(calendarEvent => (
                  <li key={calendarEvent.id}>
                    <span>
                      <strong>{calendarEvent.title}</strong>
                      <small>{new Date(calendarEvent.start).toLocaleString()} – {new Date(calendarEvent.end).toLocaleString()}</small>
                      {calendarEvent.location && <small>{calendarEvent.location}</small>}
                    </span>
                    <button type="button" onClick={() => removeEvent(calendarEvent.id)} aria-label={`Remove ${calendarEvent.title}`}>×</button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="attendance-save-button" onClick={downloadCalendar} disabled={events.length === 0}>
              Download .ics
            </button>
          </section>

          {error && <p className="calendar-builder-error" role="alert">{error}</p>}
          {status && <p className="calendar-builder-status" role="status">{status}</p>}
          <p className="calendar-builder-note">Times are exported in UTC after conversion from your device’s local time. Events stay in this browser until you download the file.</p>
        </div>
      </section>
    </div>
  );
}
