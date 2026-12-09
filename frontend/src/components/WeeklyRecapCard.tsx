import { GlassCard, StatRow } from "./ui/Glass";
import { useEffect, useState } from "react";

export function WeeklyRecapCard({ topics, exams, trend }: { topics: number; exams: number; trend: string }) {
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => { try { setDismissed(sessionStorage.getItem("kortexa-recap-dismissed") === "1"); } catch { /* Session-only UI. */ } setVisible(true); }, []);
  if (dismissed || !visible) return null;
  const empty = topics === 0 && exams === 0 && (!trend || trend === "No trend yet" || trend === "0");
  return <GlassCard as="aside" className="weekly-recap-card">
    <div className="weekly-recap-heading"><strong><i className="recap-status-dot" aria-hidden="true" />Weekly recap</strong><button type="button" aria-label="Dismiss weekly recap" onClick={() => { setDismissed(true); try { sessionStorage.setItem("kortexa-recap-dismissed", "1"); } catch { /* Session-only UI. */ } }}>×</button></div>
    {empty ? <div className="weekly-recap-empty"><span aria-hidden="true">◷</span><p>Your weekly recap will show up here once you start studying</p></div> : <StatRow className="weekly-recap-stats" metrics={[
      { label: "topics studied", value: topics.toLocaleString() },
      { label: "exams flagged", value: exams.toLocaleString() },
      { label: "attendance trend", value: trend || "—" },
    ]} />}
  </GlassCard>;
}
