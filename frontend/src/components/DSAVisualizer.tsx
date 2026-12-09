import { useEffect, useState } from "react";
import { algorithmLabels, buildAlgorithmSteps, type AlgorithmStep, type DsaAlgorithm } from "./dsaAlgorithms";

interface DSAVisualizerProps {
  onClose: () => void;
}

export function DSAVisualizer({ onClose }: DSAVisualizerProps) {
  const [algorithm, setAlgorithm] = useState<DsaAlgorithm>("bubble");
  const [arrayInput, setArrayInput] = useState("8, 3, 5, 1, 7");
  const [targetInput, setTargetInput] = useState("5");
  const [steps, setSteps] = useState<AlgorithmStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState("");

  const isSearching = algorithm === "linear" || algorithm === "binary";
  const currentStep = steps[stepIndex];

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setStepIndex(current => Math.min(current + 1, steps.length - 1));
    }, 750);
    return () => window.clearInterval(timer);
  }, [isPlaying, steps.length]);

  useEffect(() => {
    if (steps.length > 0 && stepIndex >= steps.length - 1) setIsPlaying(false);
  }, [stepIndex, steps.length]);

  const handleBuild = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = arrayInput.split(",").map(value => value.trim());
    if (values.length < 2 || values.length > 20 || values.some(value => !/^\d+$/.test(value))) {
      setError("Enter 2–20 whole numbers from 0 to 999, separated by commas.");
      return;
    }

    const numbers = values.map(Number);
    if (numbers.some(value => value > 999)) {
      setError("Each value must be between 0 and 999.");
      return;
    }

    let target: number | undefined;
    if (isSearching) {
      if (!/^\d+$/.test(targetInput.trim()) || Number(targetInput) > 999) {
        setError("Enter a search target from 0 to 999.");
        return;
      }
      target = Number(targetInput);
    }

    if (algorithm === "binary" && numbers.some((value, index) => index > 0 && numbers[index - 1] > value)) {
      setError("Binary search requires the input numbers to be sorted in ascending order.");
      return;
    }

    setError("");
    setIsPlaying(false);
    setSteps(buildAlgorithmSteps(numbers, algorithm, target));
    setStepIndex(0);
  };

  const goToStep = (nextIndex: number) => {
    setStepIndex(Math.max(0, Math.min(nextIndex, steps.length - 1)));
  };

  return (
    <div
      className="dsa-visualizer-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="dsa-visualizer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dsa-visualizer-title"
      >
        <header className="dsa-visualizer-header">
          <div>
            <span className="eyebrow">STUDENT TOOL · RUNS LOCALLY</span>
            <h2 id="dsa-visualizer-title">DSA Visualizer</h2>
            <p>Step through common array algorithms and inspect every comparison.</p>
          </div>
          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            aria-label="Close DSA Visualizer"
          >
            ×
          </button>
        </header>

        <form className="dsa-visualizer-form" onSubmit={handleBuild}>
          <div className="dsa-visualizer-inputs">
            <label className="dsa-visualizer-field">
              <span>Algorithm</span>
              <select
                value={algorithm}
                onChange={event => {
                  const nextAlgorithm = event.target.value;
                  if (
                    nextAlgorithm === "bubble" ||
                    nextAlgorithm === "selection" ||
                    nextAlgorithm === "insertion" ||
                    nextAlgorithm === "linear" ||
                    nextAlgorithm === "binary"
                  ) {
                    setAlgorithm(nextAlgorithm);
                    setSteps([]);
                    setStepIndex(0);
                    setIsPlaying(false);
                    setError("");
                  }
                }}
              >
                {Object.entries(algorithmLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="dsa-visualizer-field">
              <span>Array values</span>
              <input
                value={arrayInput}
                onChange={event => {
                  setArrayInput(event.target.value);
                  setError("");
                }}
                maxLength={100}
                placeholder="e.g. 8, 3, 5, 1, 7"
                aria-describedby="dsa-array-help"
              />
              <small id="dsa-array-help">2–20 integers, 0 to 999</small>
            </label>
            {isSearching && (
              <label className="dsa-visualizer-field">
                <span>Target value</span>
                <input
                  inputMode="numeric"
                  value={targetInput}
                  onChange={event => {
                    setTargetInput(event.target.value);
                    setError("");
                  }}
                  maxLength={3}
                  placeholder="e.g. 5"
                />
              </label>
            )}
          </div>

          {error && <p className="dsa-visualizer-error" role="alert">{error}</p>}

          <div className="dsa-visualizer-actions">
            <button type="submit" className="attendance-save-button">Build steps</button>
          </div>
        </form>

        {currentStep && (
          <section className="dsa-visualizer-result" aria-label="Algorithm walkthrough">
            <div className="dsa-visualizer-result-heading">
              <div>
                <span className="eyebrow">{algorithmLabels[algorithm]}</span>
                <p aria-live="polite">{currentStep.message}</p>
              </div>
              <span className="dsa-visualizer-step-count">
                Step {stepIndex + 1} of {steps.length}
              </span>
            </div>

            <div
              className="dsa-visualizer-chart"
              role="img"
              aria-label={`Current array: ${currentStep.values.join(", ")}`}
            >
              {currentStep.values.map((value, index) => {
                const maxValue = Math.max(1, ...currentStep.values);
                const isActive = currentStep.activeIndices.includes(index);
                return (
                  <div
                    className={`dsa-visualizer-bar-column${isActive ? " active" : ""}${currentStep.found && isActive ? " found" : ""}`}
                    key={`${stepIndex}-${index}`}
                  >
                    <span className="dsa-visualizer-value">{value}</span>
                    <div className="dsa-visualizer-bar" style={{ height: `${Math.max(8, (value / maxValue) * 100)}%` }} />
                    <span className="dsa-visualizer-index">{index}</span>
                  </div>
                );
              })}
            </div>

            <label className="dsa-visualizer-scrubber">
              <span className="visually-hidden">Walkthrough step</span>
              <input
                type="range"
                min={0}
                max={steps.length - 1}
                value={stepIndex}
                onChange={event => {
                  setIsPlaying(false);
                  goToStep(Number(event.target.value));
                }}
              />
            </label>

            <div className="dsa-visualizer-controls">
              <button type="button" className="quiet-button" onClick={() => {
                setIsPlaying(false);
                goToStep(0);
              }}>
                Reset
              </button>
              <button
                type="button"
                className="quiet-button"
                onClick={() => {
                  setIsPlaying(false);
                  goToStep(stepIndex - 1);
                }}
                disabled={stepIndex === 0}
              >
                Previous
              </button>
              <button
                type="button"
                className="dsa-visualizer-play"
                onClick={() => setIsPlaying(value => !value)}
                disabled={stepIndex === steps.length - 1}
              >
                {isPlaying ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                className="quiet-button"
                onClick={() => {
                  setIsPlaying(false);
                  goToStep(stepIndex + 1);
                }}
                disabled={stepIndex === steps.length - 1}
              >
                Next
              </button>
            </div>
          </section>
        )}
      </section>
    </div>
  );
}
