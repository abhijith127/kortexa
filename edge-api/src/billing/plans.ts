/**
 * Kortexa plan catalogue — the single server-side source of truth for what each
 * plan unlocks. The frontend keeps a display copy in frontend/src/billing/plans.ts;
 * keep the two in step. Enforcement always happens here.
 */
export type PlanId = "free" | "pro" | "max";

export type Feature =
  | "deep_trace"      // Deep Trace response depth
  | "studio_forge"    // Studio / Forge coding agent
  | "image_gen"       // image creations
  | "video_gen"       // explainer / video creations
  | "research"        // multi-step web research
  | "connectors"      // Gmail, Calendar, Drive… (MCP connectors)
  | "plugins"         // install plugins & custom skills
  | "projects"        // project workspaces with shared knowledge
  | "agent_bridge"    // local app bridge / computer actions
  | "priority_models"; // premium model lanes

export interface Plan {
  id: PlanId;
  name: string;
  priceMonthlyInr: number;
  priceYearlyInr: number;
  dailyTokens: number;
  /** Per-day usage cap per feature; 0 = locked, Infinity = unlimited. */
  limits: Record<Feature, number>;
}

const unlimited = Number.POSITIVE_INFINITY;

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free", name: "Free", priceMonthlyInr: 0, priceYearlyInr: 0, dailyTokens: 10_000,
    limits: { deep_trace: 0, studio_forge: 5, image_gen: 3, video_gen: 0, research: 0, connectors: 1, plugins: 0, projects: 1, agent_bridge: 0, priority_models: 0 },
  },
  pro: {
    id: "pro", name: "Pro", priceMonthlyInr: 199, priceYearlyInr: 1_990, dailyTokens: 100_000,
    limits: { deep_trace: unlimited, studio_forge: unlimited, image_gen: 30, video_gen: 5, research: 10, connectors: unlimited, plugins: unlimited, projects: unlimited, agent_bridge: 0, priority_models: 50 },
  },
  max: {
    id: "max", name: "Max", priceMonthlyInr: 499, priceYearlyInr: 4_990, dailyTokens: 300_000,
    limits: { deep_trace: unlimited, studio_forge: unlimited, image_gen: 100, video_gen: 25, research: unlimited, connectors: unlimited, plugins: unlimited, projects: unlimited, agent_bridge: unlimited, priority_models: unlimited },
  },
};

export const isPlanId = (value: unknown): value is PlanId => value === "free" || value === "pro" || value === "max";

export function entitlements(planId: PlanId) {
  const plan = PLANS[planId];
  return {
    plan: plan.id,
    name: plan.name,
    dailyTokens: plan.dailyTokens,
    limits: Object.fromEntries(Object.entries(plan.limits).map(([k, v]) => [k, Number.isFinite(v) ? v : -1])) as Record<Feature, number>,
  };
}
