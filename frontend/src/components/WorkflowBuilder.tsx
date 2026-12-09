import { LiquidGlassToggle } from "./ui/LiquidGlassSlider";
import { useEffect, useState } from "react";
import { offerUndo } from "../lib/undo";

type WorkflowAction = "manual" | "calendar" | "email" | "whatsapp";

interface WorkflowStep {
  id: string;
  title: string;
  notes: string;
  action: WorkflowAction;
}

interface Workflow {
  id: string;
  name: string;
  steps: WorkflowStep[];
}

interface WorkflowBuilderProps {
  storageKey: string;
  onClose: () => void;
  onOpenTool: (action: Exclude<WorkflowAction, "manual">) => void;
}

const templates: Array<{ name: string; steps: Array<Omit<WorkflowStep, "id">> }> = [
  {
    name: "Plan an event",
    steps: [
      { title: "Add the event to my calendar", notes: "Set the date, time, location, and notes.", action: "calendar" },
      { title: "Draft an email invitation", notes: "Review the invitation before opening Gmail.", action: "email" },
      { title: "Prepare a WhatsApp reminder", notes: "Review the message before opening WhatsApp.", action: "whatsapp" },
    ],
  },
  {
    name: "Weekly family planning",
    steps: [
      { title: "Collect the week's dates and priorities", notes: "Add deadlines, appointments, and family plans.", action: "manual" },
      { title: "Add important dates to the calendar", notes: "Create events and download the calendar file.", action: "calendar" },
      { title: "Share the plan with the family", notes: "Draft and review a message before sharing.", action: "whatsapp" },
    ],
  },
  {
    name: "Follow up after a meeting",
    steps: [
      { title: "Record the next meeting or deadline", notes: "Add a calendar event if a follow-up is needed.", action: "calendar" },
      { title: "Draft a follow-up email", notes: "Include decisions and next steps, then review the draft.", action: "email" },
    ],
  },
];

const actionLabels: Record<WorkflowAction, string> = {
  manual: "Checklist step",
  calendar: "Open Calendar Builder",
  email: "Open Gmail Automator",
  whatsapp: "Open WhatsApp Automator",
};

function isWorkflowAction(value: unknown): value is WorkflowAction {
  return value === "manual" || value === "calendar" || value === "email" || value === "whatsapp";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseWorkflows(raw: string | null): Workflow[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved workflows have an invalid format.");

  return parsed.map((item, workflowIndex) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      !Array.isArray(item.steps)
    ) {
      throw new Error(`Saved workflow ${workflowIndex + 1} is incomplete.`);
    }

    const steps = item.steps.map((step: unknown, stepIndex: number): WorkflowStep => {
      if (
        !isRecord(step) ||
        typeof step.id !== "string" ||
        typeof step.title !== "string" ||
        typeof step.notes !== "string" ||
        !isWorkflowAction(step.action)
      ) {
        throw new Error(`Step ${stepIndex + 1} in workflow "${item.name}" is invalid.`);
      }
      return { id: step.id, title: step.title, notes: step.notes, action: step.action };
    });

    return { id: item.id, name: item.name, steps };
  });
}

function createStep(step: Omit<WorkflowStep, "id">): WorkflowStep {
  return { ...step, id: crypto.randomUUID() };
}

export function WorkflowBuilder({ storageKey, onClose, onOpenTool }: WorkflowBuilderProps) {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [name, setName] = useState("");
  const [newStepTitle, setNewStepTitle] = useState("");
  const [newStepNotes, setNewStepNotes] = useState("");
  const [newStepAction, setNewStepAction] = useState<WorkflowAction>("manual");
  const [isRunning, setIsRunning] = useState(false);
  const [completedStepIds, setCompletedStepIds] = useState<string[]>([]);
  const [status, setStatus] = useState("");

  useEffect(() => {
    try {
      const loaded = parseWorkflows(localStorage.getItem(storageKey));
      setWorkflows(loaded);
      setSelectedId(loaded[0]?.id ?? null);
      setName(loaded[0]?.name ?? "");
      setStorageReady(true);
    } catch (error) {
      console.error("Could not load saved workflows:", error);
      setStorageError(error instanceof Error ? error.message : "Could not load saved workflows.");
    }
  }, [storageKey]);

  const selectedWorkflow = workflows.find(workflow => workflow.id === selectedId) ?? null;

  const persist = (nextWorkflows: Workflow[]) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextWorkflows));
      setWorkflows(nextWorkflows);
      setStorageError("");
      return true;
    } catch (error) {
      console.error("Could not save workflows:", error);
      setStorageError(error instanceof Error ? error.message : "Could not save workflows in this browser.");
      return false;
    }
  };

  const selectWorkflow = (workflowId: string) => {
    setSelectedId(workflowId);
    setName(workflows.find(workflow => workflow.id === workflowId)?.name ?? "");
    setIsRunning(false);
    setCompletedStepIds([]);
    setStatus("");
  };

  const createWorkflow = (workflowName: string, steps: Array<Omit<WorkflowStep, "id">> = []) => {
    const workflow: Workflow = {
      id: crypto.randomUUID(),
      name: workflowName,
      steps: steps.map(createStep),
    };
    if (persist([...workflows, workflow])) {
      const previous = workflows;
      offerUndo("Workflow saved", () => { persist(previous); setSelectedId(previous[0]?.id ?? null); setName(previous[0]?.name ?? ""); });
      setSelectedId(workflow.id);
      setName(workflow.name);
      setIsRunning(false);
      setCompletedStepIds([]);
      setStatus("Workflow saved in this browser.");
      return true;
    }
    return false;
  };

  const updateSelected = (update: (workflow: Workflow) => Workflow) => {
    if (!selectedWorkflow || !storageReady) return false;
    const nextWorkflows = workflows.map(workflow =>
      workflow.id === selectedWorkflow.id ? update(workflow) : workflow,
    );
    if (persist(nextWorkflows)) {
      setStatus("Workflow saved in this browser.");
      return true;
    }
    return false;
  };

  const addStep = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newStepTitle.trim()) return;
    const previous = workflows;
    const saved = selectedWorkflow
      ? updateSelected(workflow => ({
        ...workflow,
        steps: [...workflow.steps, {
          title: newStepTitle.trim(),
          notes: newStepNotes.trim(),
          action: newStepAction,
          id: crypto.randomUUID(),
        }],
      }))
      : createWorkflow("My workflow", [{
        title: newStepTitle.trim(),
        notes: newStepNotes.trim(),
        action: newStepAction,
      }]);
    if (!saved) return;
    if (selectedWorkflow) offerUndo("Workflow step added", () => { persist(previous); });
    setNewStepTitle("");
    setNewStepNotes("");
    setNewStepAction("manual");
    setCompletedStepIds([]);
    setIsRunning(false);
  };

  const renameWorkflow = (value: string) => {
    setName(value);
    updateSelected(workflow => ({ ...workflow, name: value }));
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    if (!selectedWorkflow) return;
    const destination = index + direction;
    if (destination < 0 || destination >= selectedWorkflow.steps.length) return;
    if (updateSelected(workflow => {
      const steps = [...workflow.steps];
      [steps[index], steps[destination]] = [steps[destination], steps[index]];
      return { ...workflow, steps };
    })) {
      setIsRunning(false);
      setCompletedStepIds([]);
    }
  };

  const deleteSelected = () => {
    if (!selectedWorkflow) return;
    const previous = workflows;
    const nextWorkflows = workflows.filter(workflow => workflow.id !== selectedWorkflow.id);
    if (persist(nextWorkflows)) {
      offerUndo("Workflow deleted", () => { persist(previous); setSelectedId(selectedWorkflow.id); setName(selectedWorkflow.name); });
      const next = nextWorkflows[0] ?? null;
      setSelectedId(next?.id ?? null);
      setName(next?.name ?? "");
      setIsRunning(false);
      setCompletedStepIds([]);
      setStatus("Workflow deleted.");
    }
  };

  const toggleCompleted = (stepId: string) => {
    setCompletedStepIds(current =>
      current.includes(stepId) ? current.filter(id => id !== stepId) : [...current, stepId],
    );
  };

  const openStepTool = (action: WorkflowAction) => {
    if (action !== "manual") onOpenTool(action);
  };

  const downloadWorkflow = () => {
    if (!selectedWorkflow) return;
    try {
      const blob = new Blob([JSON.stringify(selectedWorkflow, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${selectedWorkflow.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workflow"}.json`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setStatus("Workflow export prepared.");
    } catch (error) {
      console.error("Could not export workflow:", error);
      setStorageError(error instanceof Error ? error.message : "Could not export this workflow.");
    }
  };

  const resetInvalidStorage = () => {
    try {
      const previous = localStorage.getItem(storageKey);
      localStorage.removeItem(storageKey);
      setWorkflows([]);
      if (previous) offerUndo("Saved workflows cleared", () => {
        localStorage.setItem(storageKey, previous);
        const restored = parseWorkflows(previous);
        setWorkflows(restored); setSelectedId(restored[0]?.id ?? null); setName(restored[0]?.name ?? "");
      });
      setSelectedId(null);
      setName("");
      setStorageError("");
      setStorageReady(true);
      setStatus("Invalid saved data cleared. You can now create a workflow.");
    } catch (error) {
      console.error("Could not clear invalid workflow data:", error);
      setStorageError(error instanceof Error ? error.message : "Could not clear saved workflow data.");
    }
  };

  return (
    <div
      className="workflow-builder-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="workflow-builder-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="workflow-builder-title"
      >
        <header className="workflow-builder-header">
          <div>
            <span className="eyebrow">AUTOMATION &amp; TOOLS</span>
            <h2 id="workflow-builder-title">Workflows</h2>
            <p>Save reusable checklists that launch Kortexa tools when you need them.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Workflows">×</button>
        </header>

        <div className="workflow-builder-content">
          <section className="workflow-builder-section">
            <div className="workflow-builder-list-heading">
              <h3>My workflows</h3>
              <button type="button" className="workflow-builder-secondary" onClick={() => createWorkflow("My workflow")} disabled={!storageReady}>
                New workflow
              </button>
            </div>
            {!storageReady && !storageError && <p className="workflow-builder-muted" role="status">Loading saved workflows…</p>}
            {storageReady && workflows.length === 0 && (
              <p className="workflow-builder-muted">Create a checklist or start from a recipe.</p>
            )}
            {storageReady && (
              <div className="workflow-builder-template-group">
                <h4>Start from a recipe</h4>
                <div className="workflow-builder-templates">
                  {templates.map(template => (
                    <button
                      type="button"
                      key={template.name}
                      className="workflow-builder-template"
                      onClick={() => createWorkflow(template.name, template.steps)}
                    >
                      <strong>{template.name}</strong>
                      <span>{template.steps.length} steps</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {workflows.length > 0 && (
              <div className="workflow-builder-saved-list" role="list" aria-label="Saved workflows">
                {workflows.map(workflow => (
                  <button
                    type="button"
                    role="listitem"
                    key={workflow.id}
                    className={workflow.id === selectedId ? "selected" : ""}
                    onClick={() => selectWorkflow(workflow.id)}
                  >
                    {workflow.name || "Untitled workflow"} <span>{workflow.steps.length}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {selectedWorkflow && (
            <section className="workflow-builder-section">
              <div className="workflow-builder-edit-heading">
                <label>
                  <span>Workflow name</span>
                  <input value={name} onChange={event => renameWorkflow(event.target.value)} maxLength={100} aria-label="Workflow name" />
                </label>
                <button type="button" className="workflow-builder-secondary" onClick={downloadWorkflow}>Export JSON</button>
              </div>

              <div className="workflow-builder-list-heading">
                <h3>Steps <span>{selectedWorkflow.steps.length}</span></h3>
                <div className="workflow-builder-inline-actions">
                  {!isRunning ? (
                    <button
                      type="button"
                      className="workflow-builder-primary"
                      onClick={() => {
                        setIsRunning(true);
                        setCompletedStepIds([]);
                        setStatus("Workflow started. Complete each step at your own pace.");
                      }}
                      disabled={selectedWorkflow.steps.length === 0}
                    >
                      Start workflow
                    </button>
                  ) : (
                    <button type="button" className="workflow-builder-secondary" onClick={() => {
                      setIsRunning(false);
                      setCompletedStepIds([]);
                    }}>
                      Stop run
                    </button>
                  )}
                  <button type="button" className="workflow-builder-danger" onClick={deleteSelected}>Delete</button>
                </div>
              </div>

              {selectedWorkflow.steps.length === 0 ? (
                <p className="workflow-builder-muted">Add a step to this workflow.</p>
              ) : (
                <ol className="workflow-builder-steps">
                  {selectedWorkflow.steps.map((step, index) => (
                    <li key={step.id} className={completedStepIds.includes(step.id) ? "completed" : ""}>
                      {isRunning && (
                        <LiquidGlassToggle value={completedStepIds.includes(step.id)} onChange={() => toggleCompleted(step.id)} label={`Mark ${step.title} complete`} />
                      )}
                      <div className="workflow-builder-step-copy">
                        <strong>{step.title}</strong>
                        {step.notes && <p>{step.notes}</p>}
                        <small>{actionLabels[step.action]}</small>
                      </div>
                      <div className="workflow-builder-step-actions">
                        {isRunning && step.action !== "manual" && (
                          <button type="button" onClick={() => openStepTool(step.action)}>
                            Open tool
                          </button>
                        )}
                        <button type="button" onClick={() => moveStep(index, -1)} disabled={index === 0} aria-label={`Move ${step.title} up`}>↑</button>
                        <button type="button" onClick={() => moveStep(index, 1)} disabled={index === selectedWorkflow.steps.length - 1} aria-label={`Move ${step.title} down`}>↓</button>
                        <button
                          type="button"
                          onClick={() => {
                            if (updateSelected(workflow => ({
                              ...workflow,
                              steps: workflow.steps.filter(item => item.id !== step.id),
                            }))) {
                              setIsRunning(false);
                              setCompletedStepIds([]);
                            }
                          }}
                          aria-label={`Remove ${step.title}`}
                        >×</button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {isRunning && (
                <p className="workflow-builder-progress" role="status">
                  {completedStepIds.length} of {selectedWorkflow.steps.length} steps complete
                  {completedStepIds.length === selectedWorkflow.steps.length ? " — workflow complete." : ""}
                </p>
              )}

              <form className="workflow-builder-add-form" onSubmit={addStep}>
                <h3>Add a step</h3>
                <label>
                  <span>Step name</span>
                  <input value={newStepTitle} onChange={event => setNewStepTitle(event.target.value)} maxLength={120} placeholder="Review the plan" required />
                </label>
                <label>
                  <span>Action</span>
                  <select value={newStepAction} onChange={event => {
                    if (isWorkflowAction(event.target.value)) setNewStepAction(event.target.value);
                  }}>
                    {Object.entries(actionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label>
                  <span>Notes (optional)</span>
                  <textarea value={newStepNotes} onChange={event => setNewStepNotes(event.target.value)} maxLength={500} rows={2} placeholder="What should happen in this step?" />
                </label>
                <button type="submit" className="workflow-builder-primary">Add step</button>
              </form>
            </section>
          )}

          {storageError && (
            <div className="workflow-builder-error" role="alert">
              <p>{storageError}</p>
              {!storageReady && <button type="button" className="workflow-builder-secondary" onClick={resetInvalidStorage}>Clear invalid saved workflows</button>}
            </div>
          )}
          {status && <p className="workflow-builder-status" role="status">{status}</p>}
          <p className="workflow-builder-note">
            Workflows are saved only in this browser. Starting one does not send messages or change calendars; each tool opens separately for you to review and confirm.
          </p>
        </div>
      </section>
    </div>
  );
}
