import { useEffect, useMemo, useState } from "react";
import { apiFetch, readApiError, readApiJson } from "../auth/supabase";
import { offerUndo } from "../lib/undo";

interface AttendanceRecord {
  id: number;
  subject: string;
  attended: number;
  total_classes: number;
  target_pct: number;
}

interface AttendanceGuardProps {
  onClose: () => void;
}

interface AttendanceForm {
  subject: string;
  attended: string;
  totalClasses: string;
  targetPct: string;
}

const emptyForm: AttendanceForm = {
  subject: "",
  attended: "0",
  totalClasses: "0",
  targetPct: "75",
};

export function AttendanceGuard({ onClose }: AttendanceGuardProps) {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [form, setForm] = useState<AttendanceForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState("");

  const loadRecords = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/attendance");
      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not load attendance"));
      }
      const data = await readApiJson<{ attendance?: AttendanceRecord[] }>(response);
      if (!Array.isArray(data.attendance)) {
        throw new Error("The attendance response did not include a record list.");
      }
      setRecords(data.attendance);
    } catch (loadError) {
      console.error("Attendance load error:", loadError);
      setError(loadError instanceof Error ? loadError.message : "Could not load attendance.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
  }, []);

  const totals = useMemo(() => {
    const attended = records.reduce((sum, record) => sum + record.attended, 0);
    const classes = records.reduce((sum, record) => sum + record.total_classes, 0);
    const belowTarget = records.filter(record =>
      record.total_classes > 0 &&
      record.attended / record.total_classes * 100 < record.target_pct
    ).length;
    const needed = records.reduce((sum, record) => sum + getClassesNeeded(record), 0);

    return {
      attended,
      classes,
      percentage: classes > 0 ? attended / classes * 100 : null,
      belowTarget,
      classesNeeded: Number.isFinite(needed) ? needed : null,
    };
  }, [records]);

  const updateForm = (field: keyof AttendanceForm, value: string) => {
    setForm(current => ({ ...current, [field]: value }));
  };

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const subject = form.subject.trim();
    const attended = Number(form.attended);
    const totalClasses = Number(form.totalClasses);
    const targetPct = Number(form.targetPct);

    if (!subject || subject.length > 100) {
      setError("Enter a subject name of up to 100 characters.");
      return;
    }
    if (
      !Number.isInteger(attended) ||
      !Number.isInteger(totalClasses) ||
      attended < 0 ||
      totalClasses < attended
    ) {
      setError("Enter whole class counts, with attended classes no greater than total classes.");
      return;
    }
    if (!Number.isInteger(targetPct) || targetPct < 1 || targetPct > 100) {
      setError("Set a target between 1% and 100%.");
      return;
    }

    setIsSaving(true);
    setError("");
    const previous = editingId === null ? null : records.find(record => record.id === editingId) || null;
    try {
      const response = await apiFetch(
        editingId ? `/api/attendance/${editingId}` : "/api/attendance",
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subject, attended, totalClasses, targetPct }),
        },
      );
      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not save attendance"));
      }
      if (previous) {
        offerUndo("Attendance updated", async () => {
          const undoResponse = await apiFetch(`/api/attendance/${previous.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: previous.subject, attended: previous.attended, totalClasses: previous.total_classes, targetPct: previous.target_pct }) });
          if (!undoResponse.ok) throw new Error(await readApiError(undoResponse, "Could not undo attendance update"));
          await loadRecords();
          window.dispatchEvent(new Event("kortexa-attendance-changed"));
        });
      } else {
        const saved = await readApiJson<{ attendance?: AttendanceRecord }>(response);
        if (saved.attendance) offerUndo("Attendance added", async () => {
          const undoResponse = await apiFetch(`/api/attendance/${saved.attendance!.id}`, { method: "DELETE" });
          if (!undoResponse.ok) throw new Error(await readApiError(undoResponse, "Could not undo attendance addition"));
          await loadRecords();
          window.dispatchEvent(new Event("kortexa-attendance-changed"));
        });
      }
      resetForm();
      await loadRecords();
      window.dispatchEvent(new Event("kortexa-attendance-changed"));
    } catch (saveError) {
      console.error("Attendance save error:", saveError);
      setError(saveError instanceof Error ? saveError.message : "Could not save attendance.");
    } finally {
      setIsSaving(false);
    }
  };

  const startEditing = (record: AttendanceRecord) => {
    setForm({
      subject: record.subject,
      attended: String(record.attended),
      totalClasses: String(record.total_classes),
      targetPct: String(record.target_pct),
    });
    setEditingId(record.id);
    setError("");
  };

  const deleteRecord = async (record: AttendanceRecord) => {
    if (!window.confirm(`Remove attendance for ${record.subject}?`)) return;

    setDeletingId(record.id);
    setError("");
    const deletedSnapshot = record;
    try {
      const response = await apiFetch(`/api/attendance/${record.id}`, { method: "DELETE" });
      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not remove attendance"));
      }
      if (editingId === record.id) resetForm();
      offerUndo("Attendance removed", async () => {
        const undoResponse = await apiFetch("/api/attendance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: deletedSnapshot.subject, attended: deletedSnapshot.attended, totalClasses: deletedSnapshot.total_classes, targetPct: deletedSnapshot.target_pct }) });
        if (!undoResponse.ok) throw new Error(await readApiError(undoResponse, "Could not restore attendance"));
        await loadRecords();
        window.dispatchEvent(new Event("kortexa-attendance-changed"));
      });
      await loadRecords();
      window.dispatchEvent(new Event("kortexa-attendance-changed"));
    } catch (deleteError) {
      console.error("Attendance delete error:", deleteError);
      setError(deleteError instanceof Error ? deleteError.message : "Could not remove attendance.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="attendance-guard-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !isSaving && deletingId === null) onClose();
      }}
    >
      <section
        className="attendance-guard-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendance-guard-title"
      >
        <header className="attendance-guard-header">
          <div>
            <span className="eyebrow">STUDENT TOOL</span>
            <h2 id="attendance-guard-title">Attendance Guard</h2>
            <p>Track each subject and see how many classes you need to reach your target.</p>
          </div>
          <button
            type="button"
            className="profile-close"
            onClick={onClose}
            disabled={isSaving || deletingId !== null}
            aria-label="Close Attendance Guard"
          >
            ×
          </button>
        </header>

        <div className="attendance-summary" aria-label="Attendance summary">
          <div className="attendance-summary-card">
            <span>Overall attendance</span>
            <strong>{totals.percentage === null ? "—" : `${totals.percentage.toFixed(1)}%`}</strong>
            <small>{totals.attended} attended of {totals.classes} classes</small>
          </div>
          <div className="attendance-summary-card">
            <span>Below target</span>
            <strong>{totals.belowTarget}</strong>
            <small>{totals.belowTarget === 1 ? "subject needs attention" : "subjects need attention"}</small>
          </div>
          <div className="attendance-summary-card">
            <span>Classes to reach targets</span>
            <strong>{totals.classesNeeded === null ? "—" : totals.classesNeeded}</strong>
            <small>Attend consecutively in each subject</small>
          </div>
        </div>

        <form className="attendance-form" onSubmit={event => void handleSave(event)}>
          <div className="attendance-form-heading">
            <div>
              <h3>{editingId ? "Update subject" : "Add a subject"}</h3>
              <p>Use classes attended and total classes held so far.</p>
            </div>
            {editingId !== null && (
              <button type="button" className="quiet-button" onClick={resetForm}>
                Cancel edit
              </button>
            )}
          </div>

          <div className="attendance-form-fields">
            <label>
              <span>Subject</span>
              <input
                autoComplete="off"
                maxLength={100}
                value={form.subject}
                onChange={event => updateForm("subject", event.target.value)}
                placeholder="e.g. Mathematics"
                required
                disabled={isSaving}
              />
            </label>
            <label>
              <span>Attended</span>
              <input
                type="number"
                min="0"
                step="1"
                value={form.attended}
                onChange={event => updateForm("attended", event.target.value)}
                required
                disabled={isSaving}
              />
            </label>
            <label>
              <span>Total classes</span>
              <input
                type="number"
                min="0"
                step="1"
                value={form.totalClasses}
                onChange={event => updateForm("totalClasses", event.target.value)}
                required
                disabled={isSaving}
              />
            </label>
            <label>
              <span>Target %</span>
              <input
                type="number"
                min="1"
                max="100"
                step="1"
                value={form.targetPct}
                onChange={event => updateForm("targetPct", event.target.value)}
                required
                disabled={isSaving}
              />
            </label>
            <button type="submit" className="attendance-save-button" disabled={isSaving}>
              {isSaving ? "Saving…" : editingId ? "Save changes" : "Add subject"}
            </button>
          </div>
        </form>

        {error && <p className="attendance-error" role="alert">{error}</p>}

        <section className="attendance-records" aria-label="Subject attendance records">
          <div className="attendance-records-heading">
            <h3>Your subjects</h3>
            <span>{records.length} {records.length === 1 ? "subject" : "subjects"}</span>
          </div>
          {isLoading ? (
            <p className="attendance-empty" role="status">Loading attendance…</p>
          ) : records.length === 0 ? (
            <p className="attendance-empty">Add your first subject to start tracking attendance.</p>
          ) : (
            <div className="attendance-record-list">
              {records.map(record => {
                const percentage = record.total_classes > 0
                  ? record.attended / record.total_classes * 100
                  : null;
                const needed = getClassesNeeded(record);
                const safeAbsences = getSafeAbsences(record);

                return (
                  <article className="attendance-record" key={record.id}>
                    <div className="attendance-record-top">
                      <div className="attendance-subject-copy">
                        <h4>{record.subject}</h4>
                        <span>Target {record.target_pct}%</span>
                      </div>
                      <div className="attendance-record-actions">
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => startEditing(record)}
                          disabled={isSaving || deletingId !== null}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="attendance-delete-button"
                          onClick={() => void deleteRecord(record)}
                          disabled={isSaving || deletingId !== null}
                        >
                          {deletingId === record.id ? "Removing…" : "Remove"}
                        </button>
                      </div>
                    </div>
                    <div className="attendance-progress-copy">
                      <span>{record.attended} of {record.total_classes} classes attended</span>
                      <strong>{percentage === null ? "No classes yet" : `${percentage.toFixed(1)}%`}</strong>
                    </div>
                    <div
                      className="attendance-progress-track"
                      role="progressbar"
                      aria-label={`${record.subject} attendance`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={percentage ?? 0}
                    >
                      <span
                        className={percentage !== null && percentage < record.target_pct
                          ? "attendance-progress-fill is-below-target"
                          : "attendance-progress-fill"}
                        style={{ width: `${Math.min(100, percentage ?? 0)}%` }}
                      />
                      <span
                        className="attendance-target-marker"
                        style={{ left: `${record.target_pct}%` }}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="attendance-guidance">
                      {percentage === null
                        ? "Record your first class to see your attendance status."
                        : percentage >= record.target_pct
                          ? `${safeAbsences} ${safeAbsences === 1 ? "class" : "classes"} may be missed while staying at your target.`
                          : needed === null
                            ? "A 100% target cannot be reached after any classes have been missed."
                            : `Attend the next ${needed} ${needed === 1 ? "class" : "classes"} in a row to reach your target.`}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </section>
    </div>
  );
}

function getClassesNeeded(record: AttendanceRecord): number {
  if (record.total_classes === 0) return 0;
  if (record.attended / record.total_classes * 100 >= record.target_pct) return 0;
  if (record.target_pct === 100) return Number.POSITIVE_INFINITY;
  return Math.ceil(
    (record.target_pct * record.total_classes - record.attended * 100) /
    (100 - record.target_pct),
  );
}

function getSafeAbsences(record: AttendanceRecord): number {
  if (record.total_classes === 0) return 0;
  return Math.max(
    0,
    Math.floor((record.attended * 100 - record.target_pct * record.total_classes) / record.target_pct),
  );
}
