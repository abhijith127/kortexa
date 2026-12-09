export function StudyStreakIndicator({ days }: { days: number }) {
  const fill = Math.min(days / 7, 1);
  return <span className="study-streak" title={`${days} consecutive active days`} aria-label={`${days} consecutive active days`}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle className="streak-track" cx="12" cy="12" r="9" /><circle className="streak-fill" cx="12" cy="12" r="9" style={{ strokeDashoffset: `${56.55 * (1 - fill)}` }} /></svg>
    <span>{days}</span>
  </span>;
}
