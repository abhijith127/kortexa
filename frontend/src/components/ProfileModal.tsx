import { GlassPanel, ThemePicker } from "./ui/Glass";
import { LiquidGlassSlider, LiquidGlassToggle } from "./ui/LiquidGlassSlider";
/**
 * Profile Modal - Clean settings modal for Super LLM Workspace
 */

import { useState } from "react";

interface ProfileModalProps {
  name: string;
  email: string;
  userId: string;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}

export function ProfileModal({ name: initialName, email, userId, onClose, onSave }: ProfileModalProps) {
  const [name, setName] = useState(initialName);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [preferences, setPreferences] = useState(() => {
    try { return JSON.parse(localStorage.getItem("kortexa-preferences") || "{}") as Record<string, string | boolean>; }
    catch { return {}; }
  });
  const updatePreference = (key: string, value: string | boolean) => {
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    localStorage.setItem("kortexa-preferences", JSON.stringify(next));
    if (key === "localHistory" && value === false) localStorage.removeItem(`kortexa-conversations-${userId}`);
    document.documentElement.dataset.glass = String(next.glassIntensity || "standard");
    document.documentElement.classList.toggle("reduce-motion", next.reducedMotion === true);
    window.dispatchEvent(new CustomEvent("kortexa-preferences-changed", { detail: next }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Enter a name for your profile.");
      return;
    }

    setIsSaving(true);
    setError("");
    try {
      await onSave(trimmedName);
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Your profile could not be updated.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="profile-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !isSaving) onClose();
      }}
    >
      <GlassPanel className="profile-panel" role="dialog" aria-modal="true" aria-labelledby="profile-title">
        <div className="profile-header">
          <h2 id="profile-title" className="profile-title">Profile Settings</h2>
          <button
            className="profile-close"
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close profile settings"
          >
            ×
          </button>
        </div>

        <form onSubmit={event => void handleSubmit(event)}>
          <div className="profile-field-group">
            <label className="profile-field-label" htmlFor="profile-name">
              Display Name
            </label>
            <input
              id="profile-name"
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={event => setName(event.target.value)}
              disabled={isSaving}
              className="profile-input"
            />
          </div>

          <div className="profile-preferences">
            <ThemePicker />
            <div className="profile-toggle"><LiquidGlassToggle label="Workspace sound" value={preferences.workspaceSound === true} onChange={value => updatePreference("workspaceSound", value)} /> Workspace sound</div>
            <h3>Workspace preferences</h3>
            <div><span>Glass intensity</span><LiquidGlassSlider label="Glass intensity" value={String(preferences.glassIntensity || "standard")} onChange={value => updatePreference("glassIntensity", value)} options={[{ value: "soft", label: "Soft" }, { value: "standard", label: "Standard" }, { value: "rich", label: "Rich" }]} /></div>
            <div><span>Default workspace</span><LiquidGlassSlider label="Default workspace" value={String(preferences.defaultWorkspace || "student")} onChange={value => updatePreference("defaultWorkspace", value)} options={[{ value: "student", label: "Student" }, { value: "family", label: "Personal" }]} /></div>
            <div><span>Default routing</span><LiquidGlassSlider label="Default routing" value={String(preferences.defaultAlias || "AUTO")} onChange={value => updatePreference("defaultAlias", value)} options={[{ value: "AUTO", label: "AUTO" }, { value: "kortexa-fast", label: "kortexa-fast" }, { value: "kortexa-coder", label: "kortexa-coder" }, { value: "kortexa-vision", label: "kortexa-vision" }, { value: "kortexa-audio", label: "kortexa-audio" }, { value: "kortexa-image", label: "kortexa-image" }]} /></div>
            <div className="profile-toggle"><LiquidGlassToggle label="Reduce motion" value={preferences.reducedMotion === true} onChange={value => updatePreference("reducedMotion", value)} /> Reduce motion</div>
            <div className="profile-toggle"><LiquidGlassToggle label="Save chat history" value={preferences.localHistory !== false} onChange={value => updatePreference("localHistory", value)} /> Save chat history on this device</div>
            <button type="button" className="profile-button profile-button-ghost" onClick={() => {
              localStorage.removeItem(`kortexa-conversations-${userId}`);
              localStorage.removeItem(`kortexa-forge:${userId}`);
              localStorage.removeItem(`kortexa-pinned-threads:${userId}`);
              localStorage.removeItem("kortexa-preferences");
              localStorage.removeItem("kortexa-recent-tools");
              setPreferences({});
              document.documentElement.dataset.glass = "standard";
              document.documentElement.classList.remove("reduce-motion");
              window.dispatchEvent(new CustomEvent("kortexa-preferences-changed", { detail: {} }));
            }}>Clear this device’s saved data</button>
          </div>

          <div className="profile-field-group">
            <label className="profile-field-label" htmlFor="profile-email">
              Email Address
            </label>
            <input
              id="profile-email"
              value={email}
              readOnly
              aria-describedby="profile-email-note"
              className="profile-input profile-input-readonly"
            />
            <small id="profile-email-note" className="profile-hint">
              Email is managed by your sign-in provider.
            </small>
          </div>

          {error && <p className="profile-error" role="alert">{error}</p>}

          <div className="profile-actions">
            <button
              className="profile-button profile-button-ghost"
              type="button"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              className="profile-button"
              type="submit"
              disabled={isSaving}
            >
              {isSaving ? "Saving…" : "Save Profile"}
            </button>
          </div>
        </form>
      </GlassPanel>
    </div>
  );
}
