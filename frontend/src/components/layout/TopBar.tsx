import { setMascotLook, useMascotLook } from "../ui/SkandoMascot";
import { WorkspaceFeedback } from "../ui/WorkspaceFeedback";
import { EdgeStatus, GhostButton, ThemePicker } from "../ui/Glass";
import type React from "react";
import type { ReactNode } from "react";
import type { EdgeHealthState } from "../ui/EdgeHealth";
import { DrawerSlider, HeaderChip } from "./HeaderChip";
import { ModelSelector } from "../ui/ModelSelector";
import { TokensDisplay } from "../TokensDisplay";
import "./top-bar.css";

export function HeaderSlider<T extends string | boolean>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return <HeaderChip label={label} value={options.find(option => option.value === value)?.label ?? label}>
    {close => <DrawerSlider label={label} options={options} value={value}
      onCommit={next => { onChange(next); close(); }} />}
  </HeaderChip>;
}

export function TopBar({ primary, layout, response, motion, model, engine, replay, search, health, bank, available, provider, onProvider, budget }: {
  primary: ReactNode;
  layout: ReactNode;
  response?: ReactNode;
  motion: ReactNode;
  model?: Parameters<typeof ModelSelector>[0];
  engine: { value: boolean; onChange: (value: boolean) => void };
  replay: () => void;
  search?: ReactNode;
  health: EdgeHealthState;
  bank: number;
  available?: boolean;
  provider?: string;
  onProvider: () => void;
  budget?: { remaining: number; limit: number };
}) {
  const left = budget ? Math.max(0, budget.remaining) : undefined;
  const fraction = budget ? Math.min(1, Math.max(0, budget.remaining / budget.limit)) : 1;
  const short = (n: number) => n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k` : String(n);
  const engineValue = health.state === "offline" ? "Edge Offline" : provider ? "BYOK" : left !== undefined ? `${short(left)} left` : "10k Pool";
  return <header className="workspace-topbar compact-topbar" aria-label="Workspace controls">
    <div className="topbar-primary">{primary}<EdgeStatus state={health.state} /></div>
    <div className="topbar-secondary" role="group" aria-label="Workspace options">
      {response}
      <HeaderChip label="Engine" value={engineValue} chipClassName={`budget-chip${!provider && fraction < .2 ? " is-low" : ""}`}
        icon={!provider && health.state !== "offline" ? <svg className="budget-ring" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" /><circle cx="10" cy="10" r="8" style={{ strokeDashoffset: 50.27 * (1 - fraction) }} /></svg> : undefined}>
        {close => <div className="topbar-engine">
          <DrawerSlider label="Chat engine" value={engine.value}
            options={[{ value: false, label: "Eco 10k" }, { value: true, label: "BYOK Unlimited" }]}
            onCommit={next => { close(); engine.onChange(next); }} />
          {budget && !provider && <div className="budget-detail">
            <div className="budget-bar" style={{ "--fill": fraction } as React.CSSProperties}><span /></div>
            <p><b>{left!.toLocaleString()}</b> of {budget.limit.toLocaleString()} AI tokens left today. Maths, attendance, CGPA and conversions are always 0 tokens.</p>
            {fraction < .2 && <p className="budget-warn">Running low: switch Response depth to Brief, or use your own API key (BYOK).</p>}
          </div>}
          <TokensDisplay bank={bank} available={available} provider={provider} health={{ ...health, refresh: () => { close(); health.refresh(); } }} onBYOK={() => { close(); onProvider(); }} />
        </div>}
      </HeaderChip>
      {model && <ModelSelector {...model} />}
      <HeaderChip label="System" value="Kortexa OS" width={225}>
        {close => <><ThemePicker /><div className="topbar-drawer-group">{layout}{motion}</div><GhostButton className="topbar-drawer-action" onClick={() => { close(); replay(); }}>Replay Kortexa OS intro</GhostButton><MascotLookSwitch /></> }
      </HeaderChip>
      {search}
      <WorkspaceFeedback />
    </div>
  </header>;
}

function MascotLookSwitch() {
  const look = useMascotLook();
  return <div className="mascot-look-switch" role="radiogroup" aria-label="Skando look">
    <span>Skando</span>
    {(["human", "toy"] as const).map(option => <button key={option} type="button" role="radio" aria-checked={look === option}
      onClick={() => setMascotLook(option)}>{option === "human" ? "Realistic" : "Toy"}</button>)}
  </div>;
}
