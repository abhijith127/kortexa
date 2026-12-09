import { LiquidGlassSlider } from "./ui/LiquidGlassSlider";
import { useState } from "react";
import {
  buildWhatsAppLink,
  buildWhatsAppMessage,
  buildWhatsAppReminder,
  isValidWhatsAppPhone,
  type WhatsAppMessageKind,
  type WhatsAppTone,
} from "./whatsappDraftUtils";

interface WhatsAppAutomatorProps {
  onClose: () => void;
}

const messageKinds: Array<{ value: WhatsAppMessageKind; label: string }> = [
  { value: "new", label: "Quick message" },
  { value: "follow-up", label: "Follow-up" },
  { value: "event", label: "Invitation" },
  { value: "thanks", label: "Thank you" },
  { value: "announcement", label: "Announcement" },
];

const tones: Array<{ value: WhatsAppTone; label: string }> = [
  { value: "friendly", label: "Friendly" },
  { value: "professional", label: "Professional" },
  { value: "formal", label: "Formal" },
  { value: "concise", label: "Concise" },
];

export function WhatsAppAutomator({ onClose }: WhatsAppAutomatorProps) {
  const [activeTab, setActiveTab] = useState<"message" | "reminder">("message");
  const [phone, setPhone] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [kind, setKind] = useState<WhatsAppMessageKind>("new");
  const [tone, setTone] = useState<WhatsAppTone>("friendly");
  const [details, setDetails] = useState("");
  const [signature, setSignature] = useState("");
  const [reminder, setReminder] = useState("");
  const [reminderAt, setReminderAt] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const phoneError = phone.trim() && !isValidWhatsAppPhone(phone)
    ? "Start the phone number with + or 00, then include its country code (8–15 digits)."
    : "";
  const whatsappUrl = message && !phoneError ? buildWhatsAppLink(phone, message) : "";

  const createMessage = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const generated = buildWhatsAppMessage({ kind, tone, recipientName, details, signature });
      setMessage(generated);
      setError("");
      setStatus("Message created locally. Review it before opening WhatsApp.");
    } catch (draftError) {
      setError(draftError instanceof Error ? draftError.message : "Could not create the message.");
      setStatus("");
    }
  };

  const createReminder = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const generated = buildWhatsAppReminder(recipientName, reminder, reminderAt, tone);
      setMessage(generated);
      setError("");
      setStatus("Reminder message created locally. It is not scheduled or sent.");
    } catch (draftError) {
      setError(draftError instanceof Error ? draftError.message : "Could not create the reminder.");
      setStatus("");
    }
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setError("");
      setStatus("Message copied to the clipboard.");
    } catch (copyError) {
      console.error("Could not copy WhatsApp message:", copyError);
      setError("Clipboard access failed. Check browser permissions and try again.");
      setStatus("");
    }
  };

  const prefillChat = () => {
    window.dispatchEvent(new CustomEvent("prompt-prefill", {
      detail: [
        `Improve this ${tone} WhatsApp message. Keep it natural and concise, preserve all facts, and do not invent details.`,
        "Message:",
        message,
      ].join("\n"),
    }));
    onClose();
  };

  return (
    <div
      className="whatsapp-automator-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="whatsapp-automator-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="whatsapp-automator-title"
      >
        <header className="whatsapp-automator-header">
          <div>
            <span className="eyebrow">AUTOMATION &amp; TOOLS</span>
            <h2 id="whatsapp-automator-title">WhatsApp Automator</h2>
            <p>Create a message or reminder and open it as a prefilled WhatsApp chat.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close WhatsApp Automator">×</button>
        </header>

        <div className="whatsapp-automator-grid">
          <label>
            <span>Phone number with country code (optional)</span>
            <input type="tel" value={phone} onChange={event => setPhone(event.target.value)} maxLength={24} placeholder="+91 98765 43210" />
          </label>
          <label>
            <span>Recipient name (optional)</span>
            <input value={recipientName} onChange={event => setRecipientName(event.target.value)} maxLength={100} placeholder="Alex" />
          </label>
        </div>

        {phoneError && <p className="whatsapp-automator-error" role="alert">{phoneError}</p>}

        <div className="whatsapp-automator-tabs" role="group" aria-label="WhatsApp tools">
          <LiquidGlassSlider label="WhatsApp task" value={activeTab} onChange={setActiveTab} options={[{ value: "message", label: "Compose message" }, { value: "reminder", label: "Reminder" }]} />
        </div>

        {activeTab === "message" ? (
          <form className="whatsapp-automator-content" onSubmit={createMessage}>
            <div className="whatsapp-automator-grid">
              <label>
                <span>Message type</span>
                <select value={kind} onChange={event => {
                  const nextKind = messageKinds.find(option => option.value === event.target.value)?.value;
                  if (nextKind) setKind(nextKind);
                }}>
                  {messageKinds.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label>
                <span>Tone</span>
                <select value={tone} onChange={event => {
                  const nextTone = tones.find(option => option.value === event.target.value)?.value;
                  if (nextTone) setTone(nextTone);
                }}>
                  {tones.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            </div>
            <label>
              <span>What should the message say?</span>
              <textarea value={details} onChange={event => setDetails(event.target.value)} maxLength={2000} rows={4} placeholder="Add the key details or action you want to communicate." required />
            </label>
            <label>
              <span>Sign-off (optional)</span>
              <input value={signature} onChange={event => setSignature(event.target.value)} maxLength={100} placeholder="Your name" />
            </label>
            <button type="submit" className="attendance-save-button">Create message</button>
          </form>
        ) : (
          <form className="whatsapp-automator-content" onSubmit={createReminder}>
            <label>
              <span>What should they remember?</span>
              <textarea value={reminder} onChange={event => setReminder(event.target.value)} maxLength={1000} rows={3} placeholder="Bring the signed permission form" required />
            </label>
            <label>
              <span>Reminder date and time</span>
              <input type="datetime-local" value={reminderAt} onChange={event => setReminderAt(event.target.value)} required />
            </label>
            <label>
              <span>Tone</span>
              <select value={tone} onChange={event => {
                const nextTone = tones.find(option => option.value === event.target.value)?.value;
                if (nextTone) setTone(nextTone);
              }}>
                {tones.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <button type="submit" className="attendance-save-button">Create reminder message</button>
          </form>
        )}

        {message && (
          <section className="whatsapp-automator-preview" aria-label="Editable WhatsApp message">
            <label>
              <span>Message preview</span>
              <textarea value={message} onChange={event => setMessage(event.target.value)} maxLength={4000} rows={6} />
            </label>
            <div className="whatsapp-automator-actions">
              <button type="button" className="attendance-save-button" onClick={() => void copyMessage()}>Copy message</button>
              {whatsappUrl && (
                <a className="whatsapp-automator-link" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                  Open in WhatsApp <span aria-hidden="true">↗</span>
                </a>
              )}
              <button type="button" className="whatsapp-automator-secondary" onClick={prefillChat}>
                Refine with AI in chat
              </button>
            </div>
          </section>
        )}

        {error && <p className="whatsapp-automator-error" role="alert">{error}</p>}
        {status && <p className="whatsapp-automator-status" role="status">{status}</p>}
        <p className="whatsapp-automator-note">
          Opening WhatsApp only prefills a chat; it does not send the message. Reminders are message drafts, not scheduled sends.
        </p>
      </section>
    </div>
  );
}
