import { useState } from "react";

interface ExamSniperProps {
  onAnalyze: (prompt: string) => Promise<void>;
  onClose: () => void;
}

export function ExamSniper({ onAnalyze, onClose }: ExamSniperProps) {
  const [subject, setSubject] = useState("");
  const [pastQuestions, setPastQuestions] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedSubject = subject.trim();
    const trimmedQuestions = pastQuestions.trim();
    if (!trimmedSubject) {
      setError("Enter the subject or course name.");
      return;
    }
    if (!trimmedQuestions) {
      setError("Paste questions or topics from past papers to analyze.");
      return;
    }

    const prompt = [
      "Act as Exam Sniper, an evidence-grounded study-planning assistant.",
      `Subject: ${trimmedSubject}`,
      "Analyze only the past-paper material below. Group clearly similar questions and rank them by observed recurrence, provided marks, and topic coverage. Do not invent years, frequencies, marks, syllabus details, or statistical exam probabilities. If the evidence is insufficient, say so and describe the result as a revision priority, not a prediction.",
      "Return: (1) a concise evidence summary, (2) a ranked table with topic/question, observed evidence, priority, and a short reason, and (3) a practical revision order.",
      "Past-paper material:",
      trimmedQuestions,
    ].join("\n\n");

    onClose();
    void onAnalyze(prompt);
  };

  return (
    <div
      className="exam-sniper-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="exam-sniper-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-sniper-title"
      >
        <header className="exam-sniper-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="exam-sniper-title">Exam Sniper</h2>
            <p>Turn past-paper evidence into a focused revision order.</p>
          </div>
          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            aria-label="Close Exam Sniper"
          >
            ×
          </button>
        </header>

        <form className="exam-sniper-form" onSubmit={handleSubmit}>
          <label className="exam-sniper-field">
            <span>Subject or course</span>
            <input
              value={subject}
              onChange={event => {
                setSubject(event.target.value);
                setError("");
              }}
              maxLength={100}
              placeholder="e.g. Data Structures"
              autoFocus
              required
            />
          </label>

          <label className="exam-sniper-field">
            <span>Past-paper questions or topics</span>
            <textarea
              value={pastQuestions}
              onChange={event => {
                setPastQuestions(event.target.value);
                setError("");
              }}
              maxLength={1300}
              rows={9}
              placeholder={"Paste questions below. Add a year, paper label, or marks where you know them.\n\n2024: Explain binary search trees. (8 marks)\n2023: Construct a binary search tree for the given keys. (10 marks)"}
              required
            />
            <small>{pastQuestions.length}/1,300 characters · Include year/marks when available.</small>
          </label>

          {error && <p className="exam-sniper-error" role="alert">{error}</p>}

          <div className="exam-sniper-note">
            <span aria-hidden="true">ⓘ</span>
            <p>Priority is based on the material you provide. It can’t guarantee what will appear on your exam.</p>
          </div>

          <footer className="exam-sniper-actions">
            <button type="button" className="quiet-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="attendance-save-button">Analyze papers</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
