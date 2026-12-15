import type { ReactNode } from "react";

/** Greeting for the home screen: "Good morning / afternoon / evening, Name". */
export function HomeHero({ name, children }: { name: string; children?: ReactNode }) {
  const hour = new Date().getHours();
  // "One italic word": the time of day is set in italic, the rest stays upright.
  const [lead, word] = hour < 5 ? ["Working", "late"] : hour < 12 ? ["Good", "morning"] : hour < 17 ? ["Good", "afternoon"] : ["Good", "evening"];
  return <div className="v2-home">
    <h1 className="v2-greeting">{lead} <em>{word}</em>, {name}</h1>
    {children}
  </div>;
}

const suggestions = [
  { label: "Explain a concept", prompt: "Explain " },
  { label: "Solve maths", prompt: "Solve " },
  { label: "Make a deck", prompt: "/deck " },
  { label: "Debug my code", prompt: "Fix this code:\n\n" },
  { label: "Plan my week", prompt: "Make a study plan for this week: " },
];

export function SuggestionChips() {
  return <div className="v2-suggestions" role="group" aria-label="Suggestions">
    {suggestions.map(item => <button key={item.label} type="button" className="v2-chip"
      onClick={() => window.dispatchEvent(new CustomEvent("prompt-prefill", { detail: item.prompt }))}>{item.label}</button>)}
  </div>;
}

/** Sidebar usage card: tokens left today plus the upgrade path. */
export function UsageCard({ plan, remaining, limit, onUpgrade }: { plan: "free" | "pro" | "max"; remaining: number; limit: number; onUpgrade: () => void }) {
  const fraction = Math.max(0, Math.min(1, remaining / Math.max(1, limit)));
  const short = (value: number) => value >= 1000 ? `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k` : String(value);
  return <div className="v2-usage">
    <div className="v2-usage-row"><span>{plan === "free" ? "Free plan" : plan === "pro" ? "Kortexa Pro" : "Kortexa Max"}</span><span>{short(remaining)} left</span></div>
    <span className="v2-usage-meter" role="progressbar" aria-label="AI tokens left today" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(remaining, limit)}>
      <span style={{ transform: `scaleX(${fraction})` }} />
    </span>
    {plan !== "max" && <button type="button" className="v2-usage-cta" onClick={onUpgrade}>{plan === "free" ? "Upgrade to Pro · ₹199" : "Go Max · ₹499"}</button>}
  </div>;
}

export type MobileTab = "chat" | "today" | "create" | "me";

const tabIcons: Record<MobileTab, ReactNode> = {
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  today: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
  create: <><path d="M12 5v14M5 12h14" /></>,
  me: <><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
};

export function MobileTabBar({ active, onSelect }: { active: MobileTab; onSelect: (tab: MobileTab) => void }) {
  const tabs: [MobileTab, string][] = [["chat", "Chat"], ["today", "Today"], ["create", "Create"], ["me", "Me"]];
  return <nav className="v2-tabbar" aria-label="Main">
    {tabs.map(([tab, label]) => <button key={tab} type="button" aria-current={active === tab ? "page" : undefined} onClick={() => onSelect(tab)}>
      {active === tab && <span className="v2-tab-pill" aria-hidden="true" />}
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tabIcons[tab]}</svg>
      <span>{label}</span>
    </button>)}
  </nav>;
}
