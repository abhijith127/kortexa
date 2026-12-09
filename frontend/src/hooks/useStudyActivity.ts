import { useCallback, useEffect, useMemo, useState } from "react";

type Activity = { at: string; topic: string };
type AttendanceSnapshot = { day: string; percent: number };
const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
function read<T>(key: string | null, fallback: T): T {
  if (!key) return fallback;
  try { const value = JSON.parse(localStorage.getItem(key) || "null"); return value ?? fallback; } catch { return fallback; }
}

export function useStudyActivity(userId: string | undefined, enabled: boolean, attendancePercent: number | null) {
  const [revision, setRevision] = useState(0);
  const activityKey = userId ? `kortexa-study-activity-${userId}` : null;
  const attendanceKey = userId ? `kortexa-attendance-snapshots-${userId}` : null;

  const recordActivity = useCallback((topic: string) => {
    if (!enabled || !activityKey) return;
    const items = read<Activity[]>(activityKey, []);
    items.push({ at: new Date().toISOString(), topic: topic.trim().slice(0, 80) || "Study session" });
    try { localStorage.setItem(activityKey, JSON.stringify(items.slice(-300))); setRevision(value => value + 1); } catch { /* Keep recap available for this session only. */ }
  }, [activityKey, enabled]);

  useEffect(() => {
    if (!enabled || !attendanceKey || attendancePercent === null || !Number.isFinite(attendancePercent)) return;
    const snapshots = read<AttendanceSnapshot[]>(attendanceKey, []);
    if (snapshots.at(-1)?.day === dayKey()) return;
    snapshots.push({ day: dayKey(), percent: attendancePercent });
    try { localStorage.setItem(attendanceKey, JSON.stringify(snapshots.slice(-60))); setRevision(value => value + 1); } catch { /* Snapshot is optional. */ }
  }, [attendanceKey, attendancePercent, enabled]);

  const data = useMemo(() => {
    if (!enabled) return { streak: 0, topics: 0, trend: "No trend yet" };
    const activity = read<Activity[]>(activityKey, []);
    const dates = new Set(activity.map(item => dayKey(new Date(item.at))));
    let streak = 0;
    const cursor = new Date(); cursor.setHours(12, 0, 0, 0);
    if (!dates.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (dates.has(dayKey(cursor)) && streak < 365) { streak += 1; cursor.setDate(cursor.getDate() - 1); }
    const since = Date.now() - 7 * 86_400_000;
    const topics = new Set(activity.filter(item => Date.parse(item.at) >= since).map(item => item.topic.toLowerCase()));
    const snapshots = read<AttendanceSnapshot[]>(attendanceKey, []);
    const prior = snapshots.length > 1 ? snapshots.at(-2)!.percent : null;
    const current = snapshots.at(-1)?.percent;
    const trend = prior === null || current === undefined ? "No trend yet" : current > prior ? "Trending up" : current < prior ? "Trending down" : "Steady";
    return { streak, topics: topics.size, trend };
  }, [activityKey, attendanceKey, enabled, revision]);
  return { ...data, recordActivity };
}
