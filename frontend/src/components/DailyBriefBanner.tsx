/**
 * Daily Brief Banner - Sleek compact banner for Super LLM Workspace
 */

import { GhostButton, GlassCard } from "./ui/Glass";
import { useState, useEffect, useRef } from "react";
import { apiFetch, readApiJson } from "../auth/supabase";

interface DailyBriefBannerProps {
  mode: "student" | "family";
}

export function DailyBriefBanner({ mode }: DailyBriefBannerProps) {
  const [brief, setBrief] = useState<{ summary_json?: string | { content?: string } } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);

  useEffect(() => {
    void fetchBrief();

    // Refresh every 10 minutes
    const generate = () => void fetchBrief(true);
    window.addEventListener("open-daily-brief", generate);
    const interval = setInterval(() => void fetchBrief(), 10 * 60 * 1000);
    return () => { clearInterval(interval); window.removeEventListener("open-daily-brief", generate); };
  }, [mode]);

  const fetchBrief = async (generate = false) => {
    if (pending.current) return;
    pending.current = true;
    setRefreshing(true);
    setError("");
    try {
      const response = await apiFetch("/api/briefs", generate ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      } : undefined);
      if (response.status === 401) throw new Error("Your session has expired. Sign in again to refresh your brief.");
      if (!response.ok) {
        const failure = await response.json().catch(() => null);
        if (failure?.code === "EDGE_API_OFFLINE" && import.meta.env.DEV) {
          setError("The local Edge API is unavailable. Start pnpm dev:edge, then try Refresh again.");
          return;
        }
        throw new Error("Couldn't refresh your brief. Try again.");
      }
      const data = await readApiJson<{ brief?: { summary_json?: string | { content?: string } } }>(response);
      setBrief(data.brief || null);
    } catch (e) {
      console.error("Failed to fetch brief:", e);
      setError(e instanceof Error && /session has expired/i.test(e.message)
        ? "Your session has expired. Sign in again to refresh your brief."
        : "Couldn’t refresh your brief. Try again.");
    } finally {
      pending.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Check if it's 7:30 AM UTC
  const isBriefTime = (() => {
    const now = new Date();
    const hours = now.getUTCHours();
    const minutes = now.getUTCMinutes();
    return hours === 7 && minutes === 30;
  })();

  if (loading) return <GlassCard className="daily-brief" role="status">Loading your daily brief…</GlassCard>;
  const summary = typeof brief?.summary_json === "string"
    ? parseBriefContent(brief.summary_json)
    : brief?.summary_json?.content || "";

  return (
    <GlassCard className={`daily-brief ${isBriefTime ? "brief-new" : ""}`}>
      <div className="daily-brief-content">
        <div className="daily-brief-header">
          {isBriefTime && (
            <span className="daily-brief-icon" aria-hidden="true">🌅</span>
          )}
          <div className="daily-brief-text">
            {(isBriefTime || mode === "family") && <span className="daily-brief-label">7:30 AM Daily Brief</span>}
            {brief && summary.length > 120 ? (
              <details className="brief-details">
                <summary className="brief-summary">
                  {summary.slice(0, 120)}…
                </summary>
                <p className="brief-content">{summary}</p>
              </details>
            ) : brief ? (
              <p className="brief-placeholder">{summary}</p>
            ) : (
              <p className="brief-placeholder">
                {mode === "student"
                  ? "Your student dashboard is ready. Get study tips, exam alerts, and daily progress."
                  : "Family dashboard ready. Track expenses, schedule events, and manage contacts."
                }
              </p>
            )}
          </div>
        </div>

        <GhostButton className="brief-refresh" onClick={() => void fetchBrief(true)} loading={refreshing}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </GhostButton>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </GlassCard>
  );
}

function parseBriefContent(value: string): string {
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object" && "content" in parsed && typeof parsed.content === "string") {
      return parsed.content;
    }
  } catch {
    return value;
  }
  return value;
}
