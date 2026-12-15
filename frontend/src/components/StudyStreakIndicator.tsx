import { useEffect, useRef } from "react";
import { burst, RollingNumber } from "./ui/craft";

const milestones = [3, 7, 14, 30, 60, 100];

export function StudyStreakIndicator({ days }: { days: number }) {
  const fill = Math.min(days / 7, 1);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!milestones.includes(days)) return;
    const key = `kortexa-streak-celebrated-${days}`;
    try {
      if (localStorage.getItem(key) === new Date().toDateString()) return;
      localStorage.setItem(key, new Date().toDateString());
    } catch { /* Celebration still shows once per mount. */ }
    const timer = window.setTimeout(() => burst(ref.current), 450);
    return () => window.clearTimeout(timer);
  }, [days]);
  return <span ref={ref} className="study-streak" data-milestone={milestones.includes(days) || undefined}
    title={`${days} consecutive active days`} aria-label={`${days} consecutive active days`}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle className="streak-track" cx="12" cy="12" r="9" /><circle className="streak-fill" cx="12" cy="12" r="9" style={{ strokeDashoffset: `${56.55 * (1 - fill)}` }} /></svg>
    <RollingNumber value={days} />
  </span>;
}
