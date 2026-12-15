import { useState } from "react";
import { apiFetch } from "../auth/supabase";
import { LiquidGlassSlider } from "./ui/LiquidGlassSlider";

const providers = [
  { value: "google", label: "Google AI Studio", keys: "https://aistudio.google.com/api-keys" },
  { value: "groq", label: "Groq", keys: "https://console.groq.com/keys" },
  { value: "cerebras", label: "Cerebras", keys: "https://cloud.cerebras.ai/" },
  { value: "mistral", label: "Mistral", keys: "https://console.mistral.ai/api-keys" },
  { value: "openrouter", label: "OpenRouter", keys: "https://openrouter.ai/keys" },
  { value: "requesty", label: "Requesty", keys: "https://app.requesty.ai/manage-api-keys" },
  { value: "anthropic", label: "Anthropic", keys: "https://console.anthropic.com/settings/keys" },
] as const;

export type BYOKSettings = { provider: typeof providers[number]["value"]; key: string };

export function byokProviderName(provider?: string) {
  return providers.find(item => item.value === provider)?.label;
}

export function BYOKModal({ onClose, onSave, initialSettings }: { onClose: () => void; onSave: (settings?: BYOKSettings) => void; initialSettings?: BYOKSettings }) {
  const [provider, setProvider] = useState<BYOKSettings["provider"]>(initialSettings?.provider ?? "google");
  const [key, setKey] = useState(initialSettings?.key ?? "");
  const [reveal, setReveal] = useState(false);
  const [check, setCheck] = useState<{ state: "idle" | "testing" | "ok" | "bad"; message: string }>({ state: "idle", message: "" });
  const testKey = async () => {
    setCheck({ state: "testing", message: "Checking with the provider…" });
    try {
      const response = await apiFetch("/api/byok/test", { method: "POST", headers: { "X-BYOK-Provider": provider, "X-BYOK-Key": key.trim() } });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; message?: string };
      setCheck({ state: data.ok ? "ok" : "bad", message: data.message ?? "Could not check the key." });
    } catch {
      setCheck({ state: "bad", message: "Could not reach Kortexa. Check your connection and try again." });
    }
  };
  const selected = providers.find(item => item.value === provider)!;

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="modal-panel provider-pool-drawer" role="dialog" aria-modal="true" aria-labelledby="byok-title" onSubmit={event => {
      event.preventDefault();
      if (key.trim()) onSave({ provider, key: key.trim() });
    }}>
      <div className="modal-header"><h3 id="byok-title" className="modal-title">BYOK Unlimited</h3>
        <p className="modal-subtitle">Your key stays in page memory and is sent with requests routed to your provider.</p>
      </div>
      <div className="modal-body">
        <LiquidGlassSlider label="BYOK provider" options={providers} value={provider} onChange={value => {
          setProvider(value);
          setKey(value === initialSettings?.provider ? initialSettings.key : "");
          setCheck({ state: "idle", message: "" });
        }} />
        <div className="input-group">
          <label className="input-label" htmlFor="byok-key">{selected.label} API key</label>
          <input className="input-field" type={reveal ? "text" : "password"} id="byok-key" value={key} onChange={event => { setKey(event.target.value); setCheck({ state: "idle", message: "" }); }} required maxLength={1024} autoComplete="off" />
          <div className="byok-key-row">
            <button type="button" className="byok-reveal" aria-pressed={reveal} onClick={() => setReveal(value => !value)}>{reveal ? "Hide key" : "Show key"}</button>
            {key.trim() && <span className="byok-preview" aria-live="polite">{key.trim().length < 12 ? "That key looks short" : `Ends in …${key.trim().slice(-4)}`}</span>}
          </div>
          <div className="byok-test">
            <button type="button" disabled={!key.trim() || check.state === "testing"} onClick={() => void testKey()}>Test key</button>
            {check.message && <span role="status" data-state={check.state}>{check.message}</span>}
          </div>
          <a href={selected.keys} target="_blank" rel="noreferrer">Get a key from {selected.label}</a>
        </div>
      </div>
      <div className="modal-footer">
        {initialSettings && <button type="button" onClick={() => onSave(undefined)}>Disconnect key</button>}
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={!key.trim()}>Use key</button>
      </div>
    </form>
  </div>;
}
