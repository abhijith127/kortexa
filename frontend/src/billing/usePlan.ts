import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../auth/supabase";
import type { Feature, PlanId } from "./plans";

export type PlanState = { plan: PlanId; name: string; dailyTokens: number; limits: Partial<Record<Feature, number>>; usage: Partial<Record<Feature, number>>; renewsAt: string | null };
const freeState: PlanState = { plan: "free", name: "Free", dailyTokens: 10_000, limits: {}, usage: {}, renewsAt: null };

/** Current plan from the edge API; Free until it answers. */
export function usePlan(enabled: boolean) {
  const [state, setState] = useState<PlanState>(freeState);
  const refresh = useCallback(async () => {
    try {
      const response = await apiFetch("/api/billing/plan");
      if (response.ok) setState({ ...freeState, ...(await response.json()) as PlanState });
    } catch { /* Offline: keep the last known plan. */ }
  }, []);
  useEffect(() => { if (enabled) void refresh(); }, [enabled, refresh]);
  useEffect(() => {
    const onFocus = () => { if (enabled) void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [enabled, refresh]);
  return { ...state, refresh };
}

/** Ask the app to show the upgrade dialog (from anywhere, e.g. after a 402). */
export function requestUpgrade(detail: { feature?: Feature; message?: string; plan?: PlanId } = {}) {
  window.dispatchEvent(new CustomEvent("kortexa-upgrade", { detail }));
}

/** Inspect an API error payload and open the upgrade dialog when it is a plan limit. */
export function handlePlanError(payload: unknown): boolean {
  const data = payload as { error?: string; diagnostics?: { code?: string; feature?: Feature; upgradeTo?: PlanId } } | null;
  if (data?.diagnostics?.code !== "PLAN_REQUIRED") return false;
  requestUpgrade({ feature: data.diagnostics.feature, message: data.error, plan: data.diagnostics.upgradeTo });
  return true;
}
