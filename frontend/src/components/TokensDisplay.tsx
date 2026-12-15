import type { EdgeHealthState } from "./ui/EdgeHealth";
import { RollingNumber } from "./ui/craft";

export function TokensDisplay({ bank, provider, available, health, onBYOK }: {
  bank: number;
  provider?: string;
  available?: boolean;
  health: EdgeHealthState;
  onBYOK: () => void;
}) {
  const offline = health.state === "offline";
  const bankLabel = (bank / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const label = offline ? "Local 0t · Edge Offline" : provider ? `BYOK Active · ${provider}`
    : `10k Pool · Bank: ${available === false ? "—" : `${bankLabel}k`} · 0t Ready`;
  return <button type="button" className="quota-provider-pill" onClick={offline ? health.refresh : onBYOK}
    aria-label={offline ? `${label} · Retry Edge` : label} title={offline ? "Retry Edge" : "Open provider settings"}>
    <span className={`quota-status-dot${offline ? " is-limited" : ""}`} aria-hidden="true" />
    <span className="quota-primary-line">{offline || provider || available === false ? label
      : <>10k Pool · Bank: <RollingNumber value={bank / 1000} format={value => value.toLocaleString(undefined, { maximumFractionDigits: 2 })} />k · 0t Ready</>}</span>
    {offline && <span className="quota-secondary-line">Retry Edge</span>}
  </button>;
}
