import { useState } from "react";
import { apiFetch, readApiError, readApiJson } from "../auth/supabase";

interface SemesterInput {
  id: string;
  sgpa: string;
  credits: string;
}

interface CGPAPrediction {
  current_sgpa: number;
  target_sgpa: number;
  remaining_subjects: number;
  required_sgpa_per_subject: number;
  minimum_marks_needed: number;
}

interface CGPAPredictorProps {
  onClose: () => void;
}

export function CGPAPredictor({ onClose }: CGPAPredictorProps) {
  const [semesters, setSemesters] = useState<SemesterInput[]>([]);
  const [target, setTarget] = useState("8");
  const [remainingCredits, setRemainingCredits] = useState("0");
  const [prediction, setPrediction] = useState<CGPAPrediction | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [error, setError] = useState("");

  const addSemester = () => {
    setSemesters(current => [...current, { id: crypto.randomUUID(), sgpa: "", credits: "" }]);
    setPrediction(null);
  };

  const updateSemester = (id: string, field: "sgpa" | "credits", value: string) => {
    setSemesters(current => current.map(semester =>
      semester.id === id ? { ...semester, [field]: value } : semester
    ));
    setPrediction(null);
  };

  const removeSemester = (id: string) => {
    setSemesters(current => current.filter(semester => semester.id !== id));
    setPrediction(null);
  };

  const handleCalculate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const targetValue = Number(target);
    const remainingValue = Number(remainingCredits);
    const completed = semesters.map(semester => ({
      sgpa: Number(semester.sgpa),
      credits: Number(semester.credits),
      hasSgpa: semester.sgpa.trim() !== "",
      hasCredits: semester.credits.trim() !== "",
    }));

    if (!Number.isFinite(targetValue) || targetValue < 0 || targetValue > 10) {
      setError("Enter a target CGPA between 0 and 10.");
      return;
    }
    if (!Number.isFinite(remainingValue) || remainingValue < 0 || remainingValue > 2000) {
      setError("Enter remaining credits between 0 and 2,000.");
      return;
    }
    if (completed.some(semester => semester.hasSgpa !== semester.hasCredits)) {
      setError("For each semester, enter both its SGPA and credit total.");
      return;
    }

    const included = completed.filter(semester => semester.hasSgpa);
    if (included.some(semester =>
      !Number.isFinite(semester.sgpa) ||
      semester.sgpa < 0 ||
      semester.sgpa > 10 ||
      !Number.isFinite(semester.credits) ||
      semester.credits <= 0 ||
      semester.credits > 200
    )) {
      setError("Semester SGPA must be 0–10 and credits must be greater than 0.");
      return;
    }
    if (included.length === 0 && remainingValue === 0) {
      setError("Add a completed semester or enter credits that are still remaining.");
      return;
    }

    setIsCalculating(true);
    setError("");
    try {
      const response = await apiFetch("/api/cgpa/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scores: included.map(semester => semester.sgpa),
          credits: included.map(semester => semester.credits),
          target: targetValue,
          remainingCredits: remainingValue,
        }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not calculate CGPA"));
      }
      const data = await readApiJson<{ prediction?: CGPAPrediction }>(response);
      if (
        !data.prediction ||
        !Number.isFinite(data.prediction.current_sgpa) ||
        !Number.isFinite(data.prediction.target_sgpa) ||
        !Number.isFinite(data.prediction.required_sgpa_per_subject)
      ) {
        throw new Error("The prediction response was incomplete.");
      }
      setPrediction(data.prediction);
    } catch (calculationError) {
      console.error("CGPA prediction error:", calculationError);
      setError(calculationError instanceof Error
        ? calculationError.message
        : "Could not calculate the CGPA prediction.");
    } finally {
      setIsCalculating(false);
    }
  };

  const remainingValue = Number(remainingCredits);
  const required = prediction?.required_sgpa_per_subject;
  const targetStatus = prediction
    ? remainingValue === 0
      ? prediction.current_sgpa >= prediction.target_sgpa
        ? "Your current CGPA already meets this target."
        : "There are no remaining credits available to reach this target."
      : required !== undefined && required <= 0
        ? "Your current CGPA already meets this target."
        : required !== undefined && required > 10
          ? "This target is not reachable on a 10-point scale with the remaining credits."
          : `You need an average of ${required?.toFixed(2)} across your remaining credits.`
    : "";

  return (
    <div
      className="cgpa-predictor-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !isCalculating) onClose();
      }}
    >
      <section
        className="cgpa-predictor-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cgpa-predictor-title"
      >
        <header className="cgpa-predictor-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="cgpa-predictor-title">CGPA Predictor</h2>
            <p>Estimate the average GPA you’ll need in your remaining credits to reach your goal.</p>
          </div>
          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            disabled={isCalculating}
            aria-label="Close CGPA Predictor"
          >
            ×
          </button>
        </header>

        <form className="cgpa-form" onSubmit={event => void handleCalculate(event)}>
          <div className="cgpa-semesters-heading">
            <div>
              <h3>Completed semesters</h3>
              <p>Enter each semester’s SGPA and total credits.</p>
            </div>
            <button type="button" className="quiet-button" onClick={addSemester} disabled={isCalculating}>
              + Add semester
            </button>
          </div>

          {semesters.length > 0 ? (
            <div className="cgpa-semester-list">
              <div className="cgpa-semester-labels" aria-hidden="true">
                <span>Semester SGPA</span>
                <span>Credits</span>
                <span />
              </div>
              {semesters.map((semester, index) => (
                <div className="cgpa-semester-row" key={semester.id}>
                  <label>
                    <span className="sr-only">Semester {index + 1} SGPA</span>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.01"
                      value={semester.sgpa}
                      onChange={event => updateSemester(semester.id, "sgpa", event.target.value)}
                      placeholder="e.g. 8.2"
                      disabled={isCalculating}
                    />
                  </label>
                  <label>
                    <span className="sr-only">Semester {index + 1} credits</span>
                    <input
                      type="number"
                      min="0.01"
                      max="200"
                      step="0.5"
                      value={semester.credits}
                      onChange={event => updateSemester(semester.id, "credits", event.target.value)}
                      placeholder="e.g. 24"
                      disabled={isCalculating}
                    />
                  </label>
                  <button
                    type="button"
                    className="cgpa-remove-semester"
                    onClick={() => removeSemester(semester.id)}
                    disabled={isCalculating}
                    aria-label={`Remove semester ${index + 1}`}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="cgpa-empty-semesters">
              No completed semesters added. You can still estimate a target using your remaining credits.
            </p>
          )}

          <div className="cgpa-target-fields">
            <label>
              <span>Target CGPA (0–10)</span>
              <input
                type="number"
                min="0"
                max="10"
                step="0.01"
                value={target}
                onChange={event => {
                  setTarget(event.target.value);
                  setPrediction(null);
                }}
                required
                disabled={isCalculating}
              />
            </label>
            <label>
              <span>Credits remaining</span>
              <input
                type="number"
                min="0"
                max="2000"
                step="0.5"
                value={remainingCredits}
                onChange={event => {
                  setRemainingCredits(event.target.value);
                  setPrediction(null);
                }}
                required
                disabled={isCalculating}
              />
            </label>
          </div>

          {error && <p className="cgpa-error" role="alert">{error}</p>}

          <div className="cgpa-form-footer">
            <p>Uses credit-weighted SGPA on a 10-point scale. Your entries aren’t saved.</p>
            <button type="submit" className="attendance-save-button" disabled={isCalculating}>
              {isCalculating ? "Calculating…" : "Calculate target"}
            </button>
          </div>
        </form>

        {prediction && (
          <section className="cgpa-result" aria-live="polite" aria-label="CGPA prediction">
            <div className="cgpa-result-current">
              <span>Current CGPA</span>
              <strong>{prediction.current_sgpa.toFixed(2)}</strong>
            </div>
            <div className="cgpa-result-target">
              <div>
                <span>Target CGPA</span>
                <strong>{prediction.target_sgpa.toFixed(2)}</strong>
              </div>
              <p>{targetStatus}</p>
            </div>
          </section>
        )}
      </section>
    </div>
  );
}
