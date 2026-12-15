import { forwardRef, useState } from "react";
import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from "react";

export { SegmentedControl } from "./LiquidGlassSlider";

type SurfaceProps = HTMLAttributes<HTMLElement> & { as?: "div" | "section" | "aside" | "article" };

export function GlassCard({ as: Tag = "section", className = "", ...props }: SurfaceProps) {
  return <Tag className={`glass-card ${className}`} {...props} />;
}

export function GlassPanel({ className = "", ...props }: SurfaceProps) {
  return <GlassCard className={`glass-panel ${className}`} {...props} />;
}

export function AnswerCard({ className = "", ...props }: SurfaceProps) {
  return <GlassCard as="article" className={`glass-answer ${className}`} {...props} />;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; ripple?: boolean };

const GlassButton = forwardRef<HTMLButtonElement, ButtonProps>(function GlassButton({
  className = "", type = "button", loading, disabled, ripple, onClick, children, ...props
}, ref) {
  const [pulse, setPulse] = useState<{ key: number; x: string; y: string }>();
  return <button {...props} ref={ref} type={type} className={className} disabled={loading || disabled}
    aria-busy={loading || undefined} data-loading={loading || undefined} onClick={event => {
      if (ripple) {
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = event.detail ? `${event.clientX - bounds.left}px` : "50%";
        const y = event.detail ? `${event.clientY - bounds.top}px` : "50%";
        setPulse(current => ({ key: (current?.key ?? 0) + 1, x, y }));
      }
      onClick?.(event);
    }}>
    {children}
    {pulse && <span key={pulse.key} className="glass-ripple" aria-hidden="true"
      style={{ "--ripple-x": pulse.x, "--ripple-y": pulse.y } as CSSProperties} />}
  </button>;
});

export function PrimaryButton({ className = "", ...props }: ButtonProps) {
  return <GlassButton {...props} className={`glass-button glass-primary ${className}`} />;
}

export const GhostButton = forwardRef<HTMLButtonElement, ButtonProps>(function GhostButton({ className = "", ...props }, ref) {
  return <GlassButton {...props} ref={ref} className={`glass-button glass-ghost ${className}`} />;
});

export const Pill = forwardRef<HTMLButtonElement, ButtonProps>(function Pill({ className = "", ...props }, ref) {
  return <GlassButton {...props} ref={ref} className={`glass-pill ${className}`} />;
});

export function StatusChip({ className = "", state, children, ...props }: HTMLAttributes<HTMLSpanElement> & {
  state?: "online" | "offline" | "checking";
}) {
  return <span className={`glass-pill glass-status ${className}`} data-health={state} {...props}>
    {state && <i aria-hidden="true" />}{children}
  </span>;
}

export function EdgeStatus({ state }: { state: "online" | "offline" | "checking" }) {
  return <StatusChip state={state} role="status" className="edge-health-label">
    {state === "checking" ? "Checking Edge API…" : `Edge API ${state}`}
  </StatusChip>;
}

type ComposerProps =
  | (HTMLAttributes<HTMLDivElement> & { as?: "div"; listening?: boolean })
  | (React.FormHTMLAttributes<HTMLFormElement> & { as: "form" });

export const Composer = forwardRef<HTMLDivElement, ComposerProps>(function Composer(props, ref) {
  if (props.as === "form") {
    const { as: Form, className = "", ...formProps } = props;
    return <Form {...formProps} className={`glass-composer ${className}`} />;
  }
  const { as: Container = "div", className = "", listening, ...divProps } = props;
  return <Container {...divProps} ref={ref} className={`glass-composer ${className}`} data-listening={listening || undefined} />;
});

export function StatRow({ metrics, className = "" }: {
  metrics: readonly { label: string; value: ReactNode }[];
  className?: string;
}) {
  return <div className={`glass-stat-row ${className}`}>
    {metrics.map(({ label, value }) => <span key={label}><b>{value}</b><small>{label}</small></span>)}
  </div>;
}

export function GradientHeading({ children, className = "" }: { children: string; className?: string }) {
  return <h1 className={`glass-heading ${className}`} aria-label={children}>
    {children.split(" ").map((word, index) => <span key={index} aria-hidden="true"
      style={{ "--motion-index": index } as CSSProperties}>{word}{" "}</span>)}
  </h1>;
}

type Theme = "dark" | "light" | "contrast";
type ThemeChoice = Theme | "system";
const themeKey = "kortexa-theme";
export function readThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(themeKey);
    if (saved === "light" || saved === "contrast" || saved === "dark") return saved;
  } catch { /* Theme still works for this page. */ }
  return "system";
}
/** The theme to render now. "system" (the default) follows the phone or laptop setting. */
export function readGlassTheme(): Theme {
  const choice = readThemeChoice();
  if (choice !== "system") return choice;
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
export function applyTheme() {
  document.documentElement.dataset.theme = readGlassTheme();
}
/** Keep "system" in step when the device switches between light and dark. */
export function watchSystemTheme() {
  const query = matchMedia("(prefers-color-scheme: light)");
  const update = () => { if (readThemeChoice() === "system") applyTheme(); };
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

export function ThemePicker() {
  const [theme, setTheme] = useState(readThemeChoice);
  return <label className="glass-theme-picker">Theme
    <select value={theme} onChange={event => {
      const next = event.currentTarget.value as ThemeChoice;
      setTheme(next);
      try { localStorage.setItem(themeKey, next); } catch { /* Theme remains active. */ }
      applyTheme();
      window.dispatchEvent(new Event("kortexa-settings-changed"));
    }}>
      <option value="system">Match device</option>
      <option value="dark">Dark</option>
      <option value="light">Light</option>
      <option value="contrast">High contrast</option>
    </select>
  </label>;
}

export function TransitionContent({ value, children }: { value: string; children: ReactNode }) {
  return <div key={value} className="glass-transition">{children}</div>;
}

export function QuotaMeter({ value, max }: { value: number; max: number }) {
  const fraction = Math.min(1, Math.max(0, value / Math.max(1, max)));
  return <span className="glass-meter" role="progressbar" aria-label="Daily quota remaining"
    aria-valuemin={0} aria-valuemax={Math.max(1, max)} aria-valuenow={Math.min(Math.max(0, value), Math.max(1, max))}>
    <span style={{ transform: `scaleX(${fraction})` }} />
  </span>;
}
