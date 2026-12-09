import { useState } from "react";

interface LabRecordExporterProps {
  onClose: () => void;
}

interface LabRecordSection {
  key: keyof LabRecordFields;
  title: string;
  placeholder: string;
}

interface LabRecordFields {
  aim: string;
  apparatus: string;
  theory: string;
  procedure: string;
  observations: string;
  results: string;
  precautions: string;
  conclusion: string;
}

const recordSections: LabRecordSection[] = [
  { key: "aim", title: "Aim", placeholder: "State the objective of the experiment." },
  { key: "apparatus", title: "Apparatus and materials", placeholder: "List the equipment, materials, or software used." },
  { key: "theory", title: "Theory", placeholder: "Add the relevant principles, formulas, or background." },
  { key: "procedure", title: "Procedure", placeholder: "Write the steps you performed." },
  { key: "observations", title: "Observations and data", placeholder: "Enter measured values, tables, or observations." },
  { key: "results", title: "Calculations and results", placeholder: "Show calculations and record your actual results." },
  { key: "precautions", title: "Precautions", placeholder: "List relevant safety or accuracy precautions." },
  { key: "conclusion", title: "Conclusion", placeholder: "Summarize what your results demonstrate." },
];

const emptyFields: LabRecordFields = {
  aim: "",
  apparatus: "",
  theory: "",
  procedure: "",
  observations: "",
  results: "",
  precautions: "",
  conclusion: "",
};

export function LabRecordExporter({ onClose }: LabRecordExporterProps) {
  const [title, setTitle] = useState("");
  const [course, setCourse] = useState("");
  const [date, setDate] = useState("");
  const [fields, setFields] = useState<LabRecordFields>(emptyFields);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const updateField = (key: keyof LabRecordFields, value: string) => {
    setFields(current => ({ ...current, [key]: value }));
    setError("");
    setStatus("");
  };

  const validate = () => {
    if (!title.trim()) {
      setError("Enter an experiment title before exporting.");
      return false;
    }
    if (!fields.aim.trim()) {
      setError("Add the experiment aim before exporting.");
      return false;
    }
    return true;
  };

  const buildMarkdown = () => [
    `# ${title.trim()}`,
    course.trim() ? `**Course:** ${course.trim()}` : "",
    date ? `**Date:** ${date}` : "",
    "",
    ...recordSections.flatMap(section => fields[section.key].trim()
      ? [`## ${section.title}`, "", fields[section.key].trim(), ""]
      : []),
  ].join("\n").trimEnd() + "\n";

  const downloadMarkdown = () => {
    if (!validate()) return;

    const blob = new Blob([buildMarkdown()], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeTitle = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    link.href = url;
    link.download = `${safeTitle || "lab-record"}.md`;
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      link.remove();
    }, 1000);
    setError("");
    setStatus("Markdown export started. Check your browser downloads.");
  };

  const printRecord = () => {
    if (!validate()) return;
    setError("");
    setStatus("Use your browser’s print dialog to save this record as a PDF.");
    window.print();
  };

  return (
    <div
      className="lab-record-exporter-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="lab-record-exporter-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lab-record-exporter-title"
      >
        <header className="lab-record-exporter-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="lab-record-exporter-title">Lab Record Exporter</h2>
            <p>Format your experiment notes into a previewable record for download or printing.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Lab Record Exporter">×</button>
        </header>

        <div className="lab-record-exporter-layout">
          <form
            className="lab-record-exporter-form"
            onSubmit={event => {
              event.preventDefault();
              downloadMarkdown();
            }}
          >
            <div className="lab-record-exporter-meta">
              <label>
                <span>Experiment title</span>
                <input value={title} onChange={event => {
                  setTitle(event.target.value);
                  setError("");
                  setStatus("");
                }} maxLength={120} placeholder="e.g. Determining spring constant" required />
              </label>
              <label>
                <span>Course or subject <small>Optional</small></span>
                <input value={course} onChange={event => setCourse(event.target.value)} maxLength={100} placeholder="Physics laboratory" />
              </label>
              <label>
                <span>Experiment date <small>Optional</small></span>
                <input type="date" value={date} onChange={event => setDate(event.target.value)} />
              </label>
            </div>

            {recordSections.map(section => (
              <label className="lab-record-exporter-field" key={section.key}>
                <span>{section.title}{section.key === "aim" ? " *" : ""}</span>
                <textarea
                  value={fields[section.key]}
                  onChange={event => updateField(section.key, event.target.value)}
                  maxLength={4000}
                  rows={section.key === "aim" ? 2 : 3}
                  placeholder={section.placeholder}
                  required={section.key === "aim"}
                />
              </label>
            ))}

            {error && <p className="lab-record-exporter-error" role="alert">{error}</p>}
            {status && <p className="lab-record-exporter-status" role="status">{status}</p>}

            <footer className="lab-record-exporter-actions">
              <button type="button" className="quiet-button" onClick={onClose}>Close</button>
              <button type="button" className="attendance-save-button" onClick={printRecord}>Print / Save as PDF</button>
              <button type="submit" className="attendance-save-button">Download Markdown</button>
            </footer>
          </form>

          <section className="lab-record-preview-wrap" aria-label="Lab record preview">
            <h3>Preview</h3>
            <article className="lab-record-preview">
              <h1>{title.trim() || "Experiment title"}</h1>
              {(course.trim() || date) && (
                <p className="lab-record-preview-meta">
                  {[course.trim(), date].filter(Boolean).join(" · ")}
                </p>
              )}
              {recordSections.map(section => fields[section.key].trim() && (
                <section key={section.key}>
                  <h2>{section.title}</h2>
                  <p>{fields[section.key]}</p>
                </section>
              ))}
            </article>
          </section>
        </div>

        <p className="lab-record-exporter-note">
          This tool formats only what you enter. Add your actual observations and results; it does not invent experimental data. Content stays in this browser unless you export it.
        </p>
      </section>
    </div>
  );
}
