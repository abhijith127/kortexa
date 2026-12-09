import { LiquidGlassToggle } from "./ui/LiquidGlassSlider";
import { useState } from "react";

interface CodeGeneratorProps {
  onGenerate: (prompt: string) => Promise<void>;
  onClose: () => void;
}

type CodeAction = "generate" | "explain" | "refactor";

const actionLabels: Record<CodeAction, string> = {
  generate: "Generate code",
  explain: "Explain code",
  refactor: "Improve or refactor code",
};

export function CodeGenerator({ onGenerate, onClose }: CodeGeneratorProps) {
  const [action, setAction] = useState<CodeAction>("generate");
  const [language, setLanguage] = useState("Python");
  const [request, setRequest] = useState("");
  const [includeTests, setIncludeTests] = useState(true);
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedRequest = request.trim();
    if (!trimmedRequest) {
      setError("Describe what the code should do, or paste code to review.");
      return;
    }

    const actionInstructions: Record<CodeAction, string> = {
      generate: "Write complete, runnable code for the requested behavior. Include sensible input validation and edge-case handling.",
      explain: "Explain the supplied code in clear steps. Identify its purpose, important function or class behavior, and any assumptions. Do not silently rewrite it.",
      refactor: "Improve the supplied code while preserving its intended behavior. Explain the important changes and call out any behavior that cannot be confirmed from the context.",
    };
    const testInstructions = action === "explain"
      ? includeTests
        ? "Include a short list of useful test cases for the supplied code."
        : "Do not add tests."
      : includeTests
        ? "Include useful unit tests or concrete test cases where practical."
        : "Do not add tests unless needed to explain the solution.";
    const outputInstructions = action === "explain"
      ? "Return the explanation in an AIM| block. Include a CODE| block only for short original-code snippets that help explain it. Preserve line breaks and indentation, and do not use Markdown fences inside CODE blocks."
      : "Return a short explanation first as an AIM| line, then a CODE| block containing the complete source code. Put only source code after CODE|, preserve line breaks and indentation, and do not use Markdown fences inside the code block. Do not omit sections with placeholders such as 'rest of code'.";

    const prompt = [
      `Code task: ${actionLabels[action]}. Use the coder route for this function or class task.`,
      `Target language: ${language}`,
      actionInstructions[action],
      `Tests: ${testInstructions}`,
      "User request and code context:",
      trimmedRequest,
      outputInstructions,
    ].join("\n\n");

    onClose();
    void onGenerate(prompt);
  };

  const requestPlaceholder = action === "generate"
    ? "Describe the program or function you need, including inputs, expected output, and edge cases."
    : action === "explain"
      ? "Paste the code and mention which parts you want explained."
      : "Paste the code and describe the changes you want while preserving its behavior.";

  return (
    <div
      className="code-generator-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="code-generator-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="code-generator-title"
      >
        <header className="code-generator-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="code-generator-title">Code Generator</h2>
            <p>Generate, understand, or improve code with a clear explanation.</p>
          </div>
          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            aria-label="Close Code Generator"
          >
            ×
          </button>
        </header>

        <form className="code-generator-form" onSubmit={handleSubmit}>
          <div className="code-generator-options">
            <label className="code-generator-field">
              <span>What do you need?</span>
              <select
                value={action}
                onChange={event => {
                  const nextAction = event.target.value;
                  if (nextAction === "generate" || nextAction === "explain" || nextAction === "refactor") {
                    setAction(nextAction);
                  }
                }}
              >
                {(Object.keys(actionLabels) as CodeAction[]).map(option => (
                  <option key={option} value={option}>{actionLabels[option]}</option>
                ))}
              </select>
            </label>
            <label className="code-generator-field">
              <span>Language</span>
              <select value={language} onChange={event => setLanguage(event.target.value)}>
                <option>Python</option>
                <option>JavaScript</option>
                <option>TypeScript</option>
                <option>Java</option>
                <option>C++</option>
                <option>C</option>
                <option>Go</option>
                <option>Rust</option>
                <option>SQL</option>
              </select>
            </label>
          </div>

          <label className="code-generator-field">
            <span>Requirements or code</span>
            <textarea
              value={request}
              onChange={event => {
                setRequest(event.target.value);
                setError("");
              }}
              maxLength={3500}
              rows={9}
              placeholder={requestPlaceholder}
              autoFocus
              required
            />
            <small>{request.length}/3,500 characters</small>
          </label>

          <div className="code-generator-tests">
            <LiquidGlassToggle value={includeTests} onChange={setIncludeTests} label="Include tests" />
            <span>Include useful tests or test cases where practical</span>
          </div>

          {error && <p className="code-generator-error" role="alert">{error}</p>}

          <div className="code-generator-note">
            <span aria-hidden="true">ⓘ</span>
            <p>Review generated code before running it, especially when it handles files, accounts, or external services.</p>
          </div>

          <footer className="code-generator-actions">
            <button type="button" className="quiet-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="attendance-save-button">Generate</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
