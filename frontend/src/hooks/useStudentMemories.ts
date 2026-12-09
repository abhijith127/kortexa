import { useEffect, useMemo, useState } from "react";
import { apiFetch, readApiJson } from "../auth/supabase";

export interface StudentMemory {
  id: string;
  kind: "attendance" | "task" | "exam";
  label: string;
  detail: string;
}

interface AttendanceRecord {
  id: number;
  subject: string;
  attended: number;
  total_classes: number;
  target_pct: number;
  updated_at?: string;
}

interface LocalReminder {
  id: string;
  title: string;
  notes: string;
  dueAt: string;
  completedAt: string | null;
}

interface StudyTask {
  id: string;
  title: string;
  subject: string;
  dueDate: string;
  completed: boolean;
}

function readArray<T>(key: string | null): T[] {
  if (!key) return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch {
    return [];
  }
}

function daysUntil(value: string): number {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return Number.POSITIVE_INFINITY;
  return Math.ceil((timestamp - Date.now()) / 86_400_000);
}

export function useStudentMemories(userId: string | undefined, enabled: boolean) {
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [attendanceOwner, setAttendanceOwner] = useState<string>();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [localRevision, setLocalRevision] = useState(0);

  useEffect(() => {
    const refreshLocal = () => setLocalRevision(value => value + 1);
    window.addEventListener("kortexa-student-context-changed", refreshLocal);
    window.addEventListener("storage", refreshLocal);
    const refreshAttendance = () => setRefreshKey(value => value + 1);
    window.addEventListener("kortexa-attendance-changed", refreshAttendance);
    return () => {
      window.removeEventListener("kortexa-student-context-changed", refreshLocal);
      window.removeEventListener("storage", refreshLocal);
      window.removeEventListener("kortexa-attendance-changed", refreshAttendance);
    };
  }, []);

  useEffect(() => {
    const key = userId ? `kortexa-dismissed-memories-${userId}` : null;
    if (!key) {
      setDismissedIds([]);
      return;
    }
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) || "[]");
      setDismissedIds(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
    } catch {
      setDismissedIds([]);
    }
  }, [userId]);

  useEffect(() => {
    setAttendanceOwner(userId);
    setAttendance([]);
    if (!enabled || !userId) {
      return;
    }
    let active = true;
    void apiFetch("/api/attendance")
      .then(async response => {
        if (!response.ok) return null;
        return readApiJson<{ attendance?: AttendanceRecord[] }>(response);
      })
      .then(data => {
        if (active && Array.isArray(data?.attendance)) setAttendance(data.attendance);
      })
      .catch(error => console.error("Could not load student context:", error));
    return () => { active = false; };
  }, [enabled, userId, refreshKey]);

  const { memories, nudges } = useMemo(() => {
    if (!enabled || !userId) return { memories: [] as StudentMemory[], nudges: [] as StudentMemory[] };
    const ownedAttendance = attendanceOwner === userId ? attendance : [];
    const reminders = readArray<LocalReminder>(`kortexa-reminders-${userId}`);
    const tasks = readArray<StudyTask>(`kortexa-study-plan-${userId}`);
    const lowAttendance = ownedAttendance.filter(record =>
      Number.isFinite(record.attended) && Number.isFinite(record.total_classes) && record.total_classes > 0 &&
      record.attended / record.total_classes * 100 < record.target_pct,
    );
    const pendingTasks = tasks.filter(task => !task.completed);
    const upcomingExams = reminders.filter(reminder =>
      !reminder.completedAt && /\bexam\b/i.test(`${reminder.title} ${reminder.notes}`) &&
      daysUntil(reminder.dueAt) >= 0 && daysUntil(reminder.dueAt) <= 7,
    );
    const memoryList: StudentMemory[] = [
      ...lowAttendance.map(record => ({
        id: `attendance-${record.id}`,
        kind: "attendance" as const,
        label: `Low attendance · ${record.subject}`,
        detail: `${record.attended}/${record.total_classes} classes · target ${record.target_pct}%`,
      })),
      ...upcomingExams.map(reminder => ({
        id: `exam-${reminder.id}`,
        kind: "exam" as const,
        label: `Exam reminder · ${reminder.title}`,
        detail: new Date(reminder.dueAt).toLocaleDateString(),
      })),
      ...pendingTasks.slice(0, 5).map(task => ({
        id: `task-${task.id}`,
        kind: "task" as const,
        label: `Pending · ${task.title}`,
        detail: task.subject ? `${task.subject} · due ${task.dueDate}` : `Due ${task.dueDate}`,
      })),
    ];
    return { memories: memoryList.filter(memory => !dismissedIds.includes(memory.id)).slice(0, 8), nudges: [...lowAttendance, ...upcomingExams].map(item => {
      if ("target_pct" in item) {
        return {
          id: `attendance-${item.id}`,
          kind: "attendance" as const,
          label: `${item.subject} is below its ${item.target_pct}% attendance target (${(item.attended / item.total_classes * 100).toFixed(1)}%).`,
          detail: `${item.attended} of ${item.total_classes} classes attended.`,
        };
      }
      return {
        id: `exam-${item.id}`,
        kind: "exam" as const,
        label: `${item.title} is coming up.`,
        detail: `Reminder date: ${new Date(item.dueAt).toLocaleDateString()}.`,
      };
    }).filter(memory => !dismissedIds.includes(memory.id)) };
  }, [attendance, attendanceOwner, dismissedIds, enabled, localRevision, userId]);

  const dismiss = (id: string) => {
    setDismissedIds(current => {
      const next = [...new Set([...current, id])];
      if (userId) {
        try { localStorage.setItem(`kortexa-dismissed-memories-${userId}`, JSON.stringify(next)); } catch { /* Dismissal remains active for this mount. */ }
      }
      return next;
    });
  };

  const refresh = () => setRefreshKey(value => value + 1);
  const ownedAttendance = attendanceOwner === userId ? attendance : [];
  const attendancePercent = ownedAttendance.length
    ? ownedAttendance.reduce((sum, record) => sum + (record.total_classes > 0 ? record.attended / record.total_classes * 100 : 0), 0) / ownedAttendance.length
    : null;
  return { memories, nudges, dismiss, refresh, attendancePercent };
}
