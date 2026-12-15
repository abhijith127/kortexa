import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../auth/supabase";
import { CraftIcon } from "../components/ui/craft";
import { featureCopy, formatInr, plans, type Feature, type PlanId } from "./plans";
import "./pricing.css";

const intentKey = "kortexa-upgrade-intent";

const check = <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;

export function PricingGrid({ current, onChoose, busy }: { current?: PlanId; onChoose: (plan: PlanId, cycle: "monthly" | "yearly") => void; busy?: PlanId | null }) {
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly");
  return <div className="pricing">
    <div className="pricing-cycle" role="radiogroup" aria-label="Billing cycle">
      {(["monthly", "yearly"] as const).map(value => <button key={value} type="button" role="radio" aria-checked={cycle === value} onClick={() => setCycle(value)}>
        {value === "monthly" ? "Monthly" : <>Yearly <span className="pricing-save">2 months free</span></>}
      </button>)}
    </div>
    <div className="pricing-grid">
      {plans.map(plan => {
        const price = cycle === "monthly" ? plan.monthly : plan.yearly;
        const isCurrent = current === plan.id;
        return <article key={plan.id} className="pricing-card" data-plan={plan.id} data-highlight={plan.highlight ? "" : undefined}>
          {plan.highlight && <span className="pricing-badge">{plan.highlight}</span>}
          <header>
            <h3>{plan.name}</h3>
            <p>{plan.tagline}</p>
          </header>
          <div className="pricing-price">
            <strong>{formatInr(price)}</strong>
            <span>{plan.id === "free" ? "forever" : cycle === "monthly" ? "/ month" : "/ year"}</span>
          </div>
          <div className="pricing-tokens"><b>{plan.dailyTokens}</b> AI tokens a day · <b>∞</b> 0-token skills</div>
          <button type="button" className="pricing-cta" disabled={isCurrent || busy === plan.id}
            onClick={() => onChoose(plan.id, cycle)}>
            {isCurrent ? "Your current plan" : busy === plan.id ? "Opening checkout…" : plan.id === "free" ? "Start free" : `Get ${plan.name}`}
          </button>
          <ul>{plan.features.map(feature => <li key={feature}>{check}<span>{feature}</span></li>)}</ul>
        </article>;
      })}
    </div>
    <p className="pricing-fine">Prices in INR, taxes included. Cancel anytime; your plan stays active until the period ends. Payments are handled by our payment partner, and Kortexa never sees your card or UPI details.</p>
  </div>;
}

/** Public pricing band for the opening page. */
export function PricingSection({ folded = true }: { folded?: boolean }) {
  const grid = <PricingGrid onChoose={plan => {
      if (plan !== "free") { try { localStorage.setItem(intentKey, plan); } catch { /* optional */ } }
      document.querySelector(".auth-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
      (document.querySelector(".auth-card button") as HTMLButtonElement | null)?.focus({ preventScroll: true });
    }} />;
  return <section className="pricing-section" id="pricing" aria-labelledby="pricing-title">
    <div className="pricing-head">
      <span className="pricing-eyebrow">Kortexa plans</span>
      <h2 id="pricing-title">Start free. Upgrade when you're ready.</h2>
      <p>Most of what you'll ask costs 0 tokens: maths, attendance, CGPA and conversions run instantly on the edge. Upgrade for Deep Trace, connectors, the coding agent and 10× the AI budget.</p>
    </div>
    {folded ? <details className="pricing-fold"><summary>Compare plans: Free, Pro ₹199, Max ₹499</summary>{grid}</details> : grid}
  </section>;
}

/** In-app upgrade dialog. Opens on the `kortexa-upgrade` event or a stored intent from the landing page. */
export function UpgradeDialog({ current, onChanged }: { current: PlanId; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<{ feature?: Feature; message?: string }>({});
  const [busy, setBusy] = useState<PlanId | null>(null);
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const show = (event: Event) => { setContext((event as CustomEvent).detail ?? {}); setNotice(""); setOpen(true); };
    window.addEventListener("kortexa-upgrade", show);
    try {
      const intent = localStorage.getItem(intentKey);
      if (intent) { localStorage.removeItem(intentKey); setOpen(true); }
    } catch { /* optional */ }
    return () => window.removeEventListener("kortexa-upgrade", show);
  }, []);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const choose = async (plan: PlanId, cycle: "monthly" | "yearly") => {
    if (plan === "free") { setOpen(false); return; }
    setBusy(plan); setNotice("");
    try {
      const response = await apiFetch("/api/billing/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, cycle }) });
      const data = await response.json().catch(() => ({})) as { url?: string; error?: string; diagnostics?: { code?: string } };
      if (response.ok && data.url) { window.location.assign(data.url); return; }
      if (data.diagnostics?.code === "CHECKOUT_NOT_CONFIGURED") {
        await apiFetch("/api/billing/waitlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }) }).catch(() => undefined);
        setNotice(`You're on the Kortexa ${plan === "pro" ? "Pro" : "Max"} early-access list. We'll email you the moment payments open.`);
      } else setNotice(data.error || "Checkout couldn't open. Try again in a moment.");
    } catch {
      setNotice("Checkout couldn't open. Check your connection and try again.");
    } finally { setBusy(null); onChanged(); }
  };

  const locked = context.feature ? featureCopy[context.feature] : undefined;
  return <dialog ref={dialog} className="upgrade-dialog" aria-labelledby="upgrade-title" onClose={() => setOpen(false)}
    onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
    <div className="upgrade-inner">
      <button type="button" className="upgrade-close" aria-label="Close plans" onClick={() => setOpen(false)}><CraftIcon name="close" /></button>
      <header className="upgrade-head">
        <span className="pricing-eyebrow">{locked ? `Unlock ${locked.title}` : "Kortexa plans"}</span>
        <h2 id="upgrade-title">{locked ? `${locked.title}: included with Kortexa ${locked.plan === "max" ? "Max" : "Pro"}` : "Do more with Kortexa Pro"}</h2>
        {context.message && <p>{context.message}</p>}
      </header>
      {notice && <p className="upgrade-notice" role="status">{notice}</p>}
      <PricingGrid current={current} busy={busy} onChoose={(plan, cycle) => void choose(plan, cycle)} />
    </div>
  </dialog>;
}

/** Small lock marker for gated controls. */
export function ProBadge({ plan = "pro" }: { plan?: PlanId }) {
  return <span className="pro-badge" data-plan={plan}>{plan === "max" ? "MAX" : "PRO"}</span>;
}
