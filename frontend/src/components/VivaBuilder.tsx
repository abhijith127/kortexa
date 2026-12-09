import { useState } from "react";

interface VivaBuilderProps {
  onGenerate: (prompt: string) => Promise<void>;
  onClose: () => void;
}

export function VivaBuilder({ onGenerate, onClose }: VivaBuilderProps) {
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("");
  const [questionCount, setQuestionCount] = useState("5");
  const [difficulty, setDifficulty] = useState("Mixed");
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedSubject = subject.trim();
    const trimmedTopic = topic.trim();
    if (!trimmedSubject || !trimmedTopic) {
      setError("Enter both a subject and a topic to practice.");
      return;
    }

    const prompt = [
      "Create an oral viva practice set that helps a student rehearse clear spoken answers.",
      `Subject: ${trimmedSubject}`,
      `Topic: ${trimmedTopic}`,
      level.trim() ? `Course or level: ${level.trim()}` : "",
      `Number of questions: ${questionCount}`,
      `Difficulty: ${difficulty}`,
      "Number each examiner question. For each one, provide a concise spoken-style model answer, one likely follow-up question, and the key points a strong answer should include. Progress from fundamentals to deeper understanding where appropriate. Finish with a short self-assessment rubric. Keep facts grounded in the topic; do not invent course-specific requirements, and clearly flag any assumptions.",
    ].filter(Boolean).join("\n\n");

    onClose();
    void onGenerate(prompt);
  };

  return (
    <div
      className="viva-builder-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="viva-builder-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="viva-builder-title"
      >
        <header className="viva-builder-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="viva-builder-title">Viva Builder</h2>
            <p>Prepare spoken answers with examiner-style questions and follow-ups.</p>
          </div>
          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            aria-label="Close Viva Builder"
          >
            ×
          </button>
        </header>

        <form className="viva-builder-form" onSubmit={handleSubmit}>
          <label className="viva-builder-field">
            <span>Subject</span>
            <input
              value={subject}
              onChange={event => {
                setSubject(event.target.value);
                setError("");
              }}
              maxLength={100}
              placeholder="e.g. Computer Networks"
              autoFocus
              required
            />
          </label>

          <label className="viva-builder-field">
            <span>Topic or experiment</span>
            <textarea
              value={topic}
              onChange={event => {
                setTopic(event.target.value);
                setError("");
              }}
              maxLength={800}
              rows={4}
              placeholder="e.g. TCP congestion control or the diode characteristics experiment"
              required
            />
            <small>{topic.length}/800 characters</small>
          </label>

          <div className="viva-builder-options">
            <label className="viva-builder-field">
              <span>Course or level <small>Optional</small></span>
              <input
                value={level}
                onChange={event => setLevel(event.target.value)}
                maxLength={80}
                placeholder="e.g. First-year undergraduate"
              />
            </label>
            <label className="viva-builder-field">
              <span>Questions</span>
              <select value={questionCount} onChange={event => setQuestionCount(event.target.value)}>
                <option value="5">5 questions</option>
                <option value="8">8 questions</option>
                <option value="10">10 questions</option>
              </select>
            </label>
            <label className="viva-builder-field">
              <span>Difficulty</span>
              <select value={difficulty} onChange={event => setDifficulty(event.target.value)}>
                <option>Mixed</option>
                <option>Foundational</option>
                <option>Intermediate</option>
                <option>Advanced</option>
              </select>
            </label>
          </div>

          {error && <p className="viva-builder-error" role="alert">{error}</p>}

          <div className="viva-builder-note">
            <span aria-hidden="true">ⓘ</span>
            <p>Try answering each question aloud before reading the model answer.</p>
          </div>

          <footer className="viva-builder-actions">
            <button type="button" className="quiet-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="attendance-save-button">Build viva set</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
