import { useState } from "react";

interface LabBuilderProps {
  onGenerate: (prompt: string) => Promise<void>;
  onClose: () => void;
}

export function LabBuilder({ onGenerate, onClose }: LabBuilderProps) {
  const [subject, setSubject] = useState("");
  const [experiment, setExperiment] = useState("");
  const [level, setLevel] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedSubject = subject.trim();
    const trimmedExperiment = experiment.trim();
    if (!trimmedSubject || !trimmedExperiment) {
      setError("Enter both a subject and an experiment or topic.");
      return;
    }

    const prompt = [
      "Create a clear educational lab guide for a student.",
      `Subject: ${trimmedSubject}`,
      level.trim() ? `Course or level: ${level.trim()}` : "",
      `Experiment or topic: ${trimmedExperiment}`,
      "Organize the guide into: aim, brief theory, materials, safety and supervision, procedure, observation table, calculations (if relevant), expected-result notes, conclusion, and a few viva questions. Keep the procedure appropriate for a supervised classroom using institution-approved materials. Do not invent measured results or references. If the requested experiment requires hazardous materials, dangerous conditions, or specialized equipment, do not provide actionable steps; explain the concern and suggest asking the instructor for an approved protocol or safer demonstration.",
    ].filter(Boolean).join("\n\n");

    onClose();
    void onGenerate(prompt);
  };

  return (
    <div
      className="lab-builder-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="lab-builder-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lab-builder-title"
      >
        <header className="lab-builder-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="lab-builder-title">Lab Builder</h2>
            <p>Create a structured lab guide for an instructor-approved classroom experiment.</p>
          </div>
          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            aria-label="Close Lab Builder"
          >
            ×
          </button>
        </header>

        <form className="lab-builder-form" onSubmit={handleSubmit}>
          <label className="lab-builder-field">
            <span>Subject</span>
            <input
              value={subject}
              onChange={event => {
                setSubject(event.target.value);
                setError("");
              }}
              maxLength={100}
              placeholder="e.g. Physics"
              autoFocus
              required
            />
          </label>

          <label className="lab-builder-field">
            <span>Experiment or topic</span>
            <textarea
              value={experiment}
              onChange={event => {
                setExperiment(event.target.value);
                setError("");
              }}
              maxLength={1000}
              rows={5}
              placeholder="Describe the approved experiment or the concept you need to study."
              required
            />
            <small>{experiment.length}/1,000 characters</small>
          </label>

          <label className="lab-builder-field">
            <span>Course or level <small>Optional</small></span>
            <input
              value={level}
              onChange={event => setLevel(event.target.value)}
              maxLength={80}
              placeholder="e.g. First-year undergraduate"
            />
          </label>

          {error && <p className="lab-builder-error" role="alert">{error}</p>}

          <div className="lab-builder-safety">
            <span aria-hidden="true">ⓘ</span>
            <p>Generated procedures are study aids. Follow your instructor’s approved protocol and lab safety rules.</p>
          </div>

          <footer className="lab-builder-actions">
            <button type="button" className="quiet-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="attendance-save-button">Build lab guide</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
