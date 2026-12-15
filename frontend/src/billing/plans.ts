/**
 * Display copy of the plan catalogue. Enforcement lives in
 * edge-api/src/billing/plans.ts — keep prices and limits in step with it.
 */
export type PlanId = "free" | "pro" | "max";
export type Feature = "deep_trace" | "studio_forge" | "image_gen" | "video_gen" | "research" | "connectors" | "plugins" | "projects" | "agent_bridge" | "priority_models";

export interface PlanCard {
  id: PlanId;
  name: string;
  tagline: string;
  monthly: number;
  yearly: number;
  dailyTokens: string;
  highlight?: string;
  features: string[];
}

export const plans: PlanCard[] = [
  {
    id: "free", name: "Free", tagline: "Everything you need to study and plan every day.", monthly: 0, yearly: 0, dailyTokens: "10k",
    features: [
      "Unlimited 0-token skills: maths, attendance, CGPA, unit conversions",
      "10k AI tokens a day, unused tokens roll over (up to 25k)",
      "Chat, notes, flashcards, planner and reminders",
      "3 image creations a day",
      "1 connector and 1 project",
      "Balanced and Brief answers, auto-routed to the best free model per task",
      "Repeat questions answered instantly from the shared cache (0 tokens)",
      "PPT and DOCX export from your answers",
      "Chats, settings and creations synced to your account on every device",
    ],
  },
  {
    id: "pro", name: "Pro", tagline: "For students who live in Kortexa.", monthly: 199, yearly: 1990, dailyTokens: "100k", highlight: "Most popular",
    features: [
      "Everything in Free",
      "100k AI tokens a day (10× Free) with 250k rollover",
      "Deep Trace answers with full reasoning",
      "Reviewed answers: a second model checks and fixes every hard answer",
      "Longer answers (up to 2.2k tokens) for notes, reports and code",
      "PPT with themes and AI images; explainer videos with voiceover",
      "Studio coding agent: unlimited runs",
      "Unlimited connectors: add any MCP server (GitHub, Notion and more), plus Gmail and WhatsApp drafts and calendar export",
      "Plugins, custom skills and unlimited projects",
      "Research mode: answers from real sources with citations (10 a day)",
      "30 images and 5 explainer videos a day",
    ],
  },
  {
    id: "max", name: "Max", tagline: "Maximum power for builders and power users.", monthly: 499, yearly: 4990, dailyTokens: "300k",
    features: [
      "Everything in Pro",
      "300k AI tokens a day with 750k rollover",
      "App bridge: let Kortexa act in your local apps (with approval)",
      "Unlimited research with citations",
      "Long reports, code and decks (up to 6k-token answers)",
      "100 images and 25 explainer videos with voiceover a day",
    ],
  },
];

export const featureCopy: Record<Feature, { title: string; plan: PlanId }> = {
  deep_trace: { title: "Deep Trace answers", plan: "pro" },
  studio_forge: { title: "Studio coding agent", plan: "pro" },
  image_gen: { title: "More image creations", plan: "pro" },
  video_gen: { title: "Explainer videos", plan: "pro" },
  research: { title: "Research mode", plan: "pro" },
  connectors: { title: "Unlimited connectors", plan: "pro" },
  plugins: { title: "Plugins & custom skills", plan: "pro" },
  projects: { title: "Unlimited projects", plan: "pro" },
  agent_bridge: { title: "App bridge", plan: "max" },
  priority_models: { title: "Priority models", plan: "max" },
};

export const formatInr = (value: number) => value === 0 ? "₹0" : `₹${value.toLocaleString("en-IN")}`;
