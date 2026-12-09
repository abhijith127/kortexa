import { EdgeStatus, GhostButton } from "./Glass";
import { useEffect, useState } from "react";
import "./edge-health.css";

export function useEdgeHealth(enabled: boolean) {
  const [state, setState] = useState<"checking" | "online" | "offline">("checking");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let controller: AbortController;
    async function check() {
      controller?.abort();
      const attempt = new AbortController();
      controller = attempt;
      const timeout = window.setTimeout(() => attempt.abort(), 3500);
      try {
        const res = await fetch("/api/health", { signal: attempt.signal, cache: "no-store" });
        const body = res.ok ? await res.json() : null;
        if (active && controller === attempt) setState(body?.status === "ok" ? "online" : "offline");
      } catch {
        if (active && controller === attempt) setState("offline");
      } finally { window.clearTimeout(timeout); }
    }
    void check();
    const interval = window.setInterval(check, 20_000);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      controller?.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", check);
    };
  }, [enabled, revision]);
  return { state, refresh: () => { setState("checking"); setRevision(value => value + 1); } };
}

export type EdgeHealthState = ReturnType<typeof useEdgeHealth>;

export function EdgeHealth({ health, telemetry }: { health: EdgeHealthState; telemetry?: string }) {
  return <aside className="edge-health">
    <EdgeStatus state={health.state} />
    {health.state === "offline" && <small>Local tools are available. {import.meta.env.DEV && <>Start <code>pnpm dev:edge</code></>}</small>}
    {telemetry && <span className="workspace-telemetry" role="status">{telemetry}</span>}
    <GhostButton className="edge-health-refresh" onClick={health.refresh} aria-label={health.state === "offline" ? "Retry Edge" : "Refresh Edge API status"} disabled={health.state === "checking"}>{health.state === "offline" ? "Retry Edge" : "Refresh"}</GhostButton>
  </aside>;
}
