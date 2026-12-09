import { useState } from "react";

interface NoteSummarizerProps {
  onSummarize: (prompt: string) => Promise<void>;
  onClose: () => void;
}

type SummaryFormat = "takeaways" | "outline" | "revision" | "cornell";

const formatInstructions: Record<SummaryFormat, string> = {
  takeaways: "Create a concise summary with the main ideas, key terms, and important details.",
  outline: "Organize the notes as a structured outline with clear headings and nested points.",
  revision: "Create a revision sheet with key concepts, definitions, formulas or dates present in the notes, and a short self-test. Do not claim to predict an exam.",
  cornell: "Format as Cornell notes with a concise cue/question list, detailed notes, and a short final summary.",
};

const formatLabels: Record<SummaryFormat, string> = {
  takeaways: "Key takeaways",
  outline: "Structured outline",
  revision: "Revision sheet",
  cornell: "Cornell notes",
};

export function NoteSummarizer({ onSummarize, onClose }: NoteSummarizerProps) {
  const [subject, setSubject] = useState("");
  const [format, setFormat] = useState<SummaryFormat>("takeaways");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedNotes = notes.trim();
    if (!trimmedNotes) {
      setError("Paste the notes you want summarized.");
      return;
    }

    const prompt = [
      "Act as a careful study-note summarizer.",
      subject.trim() ? `Subject or lecture: ${subject.trim()}` : "",
      formatInstructions[format],
      "Use only information in the supplied notes. Preserve important names, definitions, units, and relationships. Do not add unsupported facts. If the notes are ambiguous or incomplete, flag that instead of guessing.",
      `Source notes:\n${trimmedNotes}`,
    ].filter(Boolean).join("\n\n");

    onClose();
    void onSummarize(prompt);
  };

  return (
    <div
      className="note-summarizer-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="note-summarizer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="note-summarizer-title"
      >
        <header className="note-summarizer-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="note-summarizer-title">Note Summarizer</h2>
            <p>Turn lecture notes into a grounded summary or study-ready format.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Note Summarizer">
            ×
          </button>
        </header>

        <form className="note-summarizer-form" onSubmit={handleSubmit}>
          <div className="note-summarizer-options">
            <label className="note-summarizer-field">
              <span>Subject or lecture <small>Optional</small></span>
              <input
                value={subject}
                onChange={event => setSubject(event.target.value)}
                maxLength={100}
                placeholder="e.g. Cell biology — lecture 4"
              />
            </label>
            <label className="note-summarizer-field">
              <span>Summary style</span>
              <select
                value={format}
                onChange={event => {
                  const nextFormat = event.target.value;
                  if (nextFormat === "takeaways" || nextFormat === "outline" || nextFormat === "revision" || nextFormat === "cornell") {
                    setFormat(nextFormat);
                  }
                }}
              >
                {(Object.keys(formatLabels) as SummaryFormat[]).map(option => (
                  <option key={option} value={option}>{formatLabels[option]}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="note-summarizer-field">
            <span>Paste your notes</span>
            <textarea
              value={notes}
              onChange={event => {
                setNotes(event.target.value);
                setError("");
              }}
              maxLength={3500}
              rows={12}
              placeholder="Paste text from your lecture notes here. Keep headings and bullet points if possible."
              autoFocus
              required
            />
            <small>{notes.length}/3,500 characters</small>
          </label>

          {error && <p className="note-summarizer-error" role="alert">{error}</p>}

          <div className="note-summarizer-note">
            <span aria-hidden="true">ⓘ</span>
            <p>Check the summary against your source notes, especially for formulas, dates, and definitions.</p>
          </div>

          <footer className="note-summarizer-actions">
            <button type="button" className="quiet-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="attendance-save-button">Summarize notes</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
