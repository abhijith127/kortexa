import { useState } from "react";

interface ResumeATSProps {
  onAnalyze: (prompt: string) => Promise<void>;
  onClose: () => void;
}

export function ResumeATS({ onAnalyze, onClose }: ResumeATSProps) {
  const [role, setRole] = useState("");
  const [resume, setResume] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedResume = resume.trim();
    if (!trimmedResume) {
      setError("Paste the resume text you want reviewed.");
      return;
    }

    const prompt = [
      "Act as a careful resume and ATS-readability reviewer. Review only the text provided and do not invent qualifications, employers, dates, metrics, or skills.",
      role.trim() ? `Target role: ${role.trim()}` : "",
      jobDescription.trim()
        ? `Job description:\n${jobDescription.trim()}\n\nCompare the resume to explicit requirements in this description. Any match score must be an approximate, transparent estimate with a short rubric, not a claim about a real ATS result.`
        : "No job description was provided. Give general ATS-readability feedback and do not invent a target-role match score.",
      "Return: (1) a concise evidence-based assessment, (2) relevant strengths and gaps with the exact resume evidence, (3) prioritized, truthful edits that preserve the candidate's meaning, and (4) formatting and keyword suggestions. Mark any suggested keyword as something to include only if it accurately describes the candidate.",
      `Resume text:\n${trimmedResume}`,
    ].filter(Boolean).join("\n\n");

    onClose();
    void onAnalyze(prompt);
  };

  return (
    <div
      className="resume-ats-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="resume-ats-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="resume-ats-title"
      >
        <header className="resume-ats-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="resume-ats-title">Resume ATS Review</h2>
            <p>Get evidence-based feedback for resume readability and a target role.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Resume ATS Review">
            ×
          </button>
        </header>

        <form className="resume-ats-form" onSubmit={handleSubmit}>
          <label className="resume-ats-field">
            <span>Target role <small>Optional</small></span>
            <input
              value={role}
              onChange={event => setRole(event.target.value)}
              maxLength={120}
              placeholder="e.g. Junior data analyst"
            />
          </label>

          <label className="resume-ats-field">
            <span>Resume text</span>
            <textarea
              value={resume}
              onChange={event => {
                setResume(event.target.value);
                setError("");
              }}
              maxLength={2800}
              rows={9}
              placeholder="Paste the resume text. Keep section headings and bullet points when possible."
              autoFocus
              required
            />
            <small>{resume.length}/2,800 characters</small>
          </label>

          <label className="resume-ats-field">
            <span>Job description <small>Optional</small></span>
            <textarea
              value={jobDescription}
              onChange={event => setJobDescription(event.target.value)}
              maxLength={1200}
              rows={5}
              placeholder="Paste the job requirements for a targeted comparison."
            />
            <small>{jobDescription.length}/1,200 characters</small>
          </label>

          {error && <p className="resume-ats-error" role="alert">{error}</p>}

          <div className="resume-ats-note">
            <span aria-hidden="true">ⓘ</span>
            <p>Remove your address, phone number, email, and other personal details before submitting. Suggestions should reflect your real experience.</p>
          </div>

          <footer className="resume-ats-actions">
            <button type="button" className="quiet-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="attendance-save-button">Review resume</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
