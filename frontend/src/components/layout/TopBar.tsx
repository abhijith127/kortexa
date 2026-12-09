import { WorkspaceFeedback } from "../ui/WorkspaceFeedback";
import { EdgeStatus, GhostButton, ThemePicker } from "../ui/Glass";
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

export function TopBar({ primary, layout, response, motion, model, engine, replay, search, health, bank, available, provider, onProvider }: {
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
}) {
  return <header className="workspace-topbar compact-topbar" aria-label="Workspace controls">
    <div className="topbar-primary">{primary}<EdgeStatus state={health.state} /></div>
    <div className="topbar-secondary" role="group" aria-label="Workspace options">
      {layout}
      {response}
      {motion}
      <HeaderChip label="Engine" value={health.state === "offline" ? "Edge Offline" : provider ? "BYOK" : "10k Pool"}>
        {close => <div className="topbar-engine">
          <DrawerSlider label="Chat engine" value={engine.value}
            options={[{ value: false, label: "Eco 10k" }, { value: true, label: "BYOK Unlimited" }]}
            onCommit={next => { close(); engine.onChange(next); }} />
          <TokensDisplay bank={bank} available={available} provider={provider} health={{ ...health, refresh: () => { close(); health.refresh(); } }} onBYOK={() => { close(); onProvider(); }} />
        </div>}
      </HeaderChip>
      {model && <ModelSelector {...model} />}
      <HeaderChip label="System" value="Kortexa OS" width={225}>
        {close => <><ThemePicker /><GhostButton className="topbar-drawer-action" onClick={() => { close(); replay(); }}>Replay Kortexa OS intro</GhostButton></> }
      </HeaderChip>
      {search}
      <WorkspaceFeedback />
    </div>
  </header>;
}
