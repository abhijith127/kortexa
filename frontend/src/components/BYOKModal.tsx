import { useState } from "react";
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
        }} />
        <div className="input-group">
          <label className="input-label" htmlFor="byok-key">{selected.label} API key</label>
          <input className="input-field" type="password" id="byok-key" value={key} onChange={event => setKey(event.target.value)} required maxLength={1024} autoComplete="off" />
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
