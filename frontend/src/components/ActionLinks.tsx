import { LiquidGlassSlider } from "./ui/LiquidGlassSlider";
import { useState } from "react";
import { buildGmailComposeUrl, isValidEmailAddress } from "./gmailDraftUtils";
import { buildWhatsAppLink } from "./whatsappDraftUtils";

type LinkType = "email" | "whatsapp" | "upi";

const linkTypeLabels: Record<LinkType, string> = {
  email: "Gmail draft",
  whatsapp: "WhatsApp message",
  upi: "UPI payment request",
};
const linkTypes: LinkType[] = ["email", "whatsapp", "upi"];

function isValidUpiId(value: string): boolean {
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/.test(value.trim());
}

function buildUpiLink(
  payeeVpa: string,
  payeeName: string,
  amount: string,
  note: string,
): string {
  const vpa = payeeVpa.trim();
  if (!isValidUpiId(vpa)) {
    throw new Error("Enter a valid UPI ID, such as name@bank.");
  }

  const normalizedAmount = amount.trim();
  if (normalizedAmount && (!/^\d+(?:\.\d{1,2})?$/.test(normalizedAmount) || Number(normalizedAmount) <= 0)) {
    throw new Error("Enter an amount greater than zero with up to two decimal places.");
  }

  const parameters = new URLSearchParams({
    pa: vpa,
    cu: "INR",
  });
  if (payeeName.trim()) parameters.set("pn", payeeName.trim());
  if (normalizedAmount) parameters.set("am", Number(normalizedAmount).toFixed(2));
  if (note.trim()) parameters.set("tn", note.trim());
  return `upi://pay?${parameters.toString()}`;
}

interface ActionLinksProps {
  onClose: () => void;
}

export function ActionLinks({ onClose }: ActionLinksProps) {
  const [activeType, setActiveType] = useState<LinkType>("email");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsAppMessage, setWhatsAppMessage] = useState("");
  const [payeeVpa, setPayeeVpa] = useState("");
  const [payeeName, setPayeeName] = useState("");
  const [amount, setAmount] = useState("");
  const [upiNote, setUpiNote] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const changeType = (nextType: LinkType) => {
    setActiveType(nextType);
    setLink("");
    setError("");
    setStatus("");
  };

  const invalidateLink = () => {
    setLink("");
    setError("");
    setStatus("");
  };

  const createLink = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      let nextLink: string;
      if (activeType === "email") {
        if (email.trim() && !isValidEmailAddress(email)) {
          throw new Error("Enter a valid email address or leave the recipient blank.");
        }
        if (!subject.trim() && !emailBody.trim()) {
          throw new Error("Add a subject or message before creating the Gmail link.");
        }
        nextLink = buildGmailComposeUrl(email, subject, emailBody);
      } else if (activeType === "whatsapp") {
        if (!whatsAppMessage.trim()) {
          throw new Error("Enter a message before creating the WhatsApp link.");
        }
        nextLink = buildWhatsAppLink(phone, whatsAppMessage);
      } else {
        nextLink = buildUpiLink(payeeVpa, payeeName, amount, upiNote);
      }

      setLink(nextLink);
      setError("");
      setStatus(`${linkTypeLabels[activeType]} link created. Review it before opening.`);
    } catch (linkError) {
      setLink("");
      setStatus("");
      setError(linkError instanceof Error ? linkError.message : "Could not create this link.");
    }
  };

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setError("");
      setStatus("Link copied to the clipboard.");
    } catch (copyError) {
      console.error("Could not copy action link:", copyError);
      setStatus("");
      setError("Clipboard access failed. Check browser permissions and try again.");
    }
  };

  return (
    <div
      className="action-links-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="action-links-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="action-links-title"
      >
        <header className="action-links-header">
          <div>
            <span className="eyebrow">AUTOMATION &amp; TOOLS</span>
            <h2 id="action-links-title">Action Links</h2>
            <p>Create a link you can review, copy, or open in its target app.</p>
          </div>
          <button type="button" className="profile-close" onClick={onClose} aria-label="Close Action Links">×</button>
        </header>

        <div className="action-links-content">
          <LiquidGlassSlider label="Choose link type" value={activeType} onChange={changeType} options={linkTypes.map(value => ({ value, label: linkTypeLabels[value] }))} />

          <form className="action-links-form" onSubmit={createLink}>
            {activeType === "email" && (
              <>
                <label>
                  <span>Recipient (optional)</span>
                  <input type="email" value={email} onChange={event => {
                    setEmail(event.target.value);
                    invalidateLink();
                  }} maxLength={254} placeholder="name@example.com" />
                </label>
                <label>
                  <span>Subject</span>
                  <input value={subject} onChange={event => {
                    setSubject(event.target.value);
                    invalidateLink();
                  }} maxLength={180} placeholder="A quick note" />
                </label>
                <label>
                  <span>Message</span>
                  <textarea value={emailBody} onChange={event => {
                    setEmailBody(event.target.value);
                    invalidateLink();
                  }} maxLength={5000} rows={5} placeholder="Write the message to include in the Gmail draft." />
                </label>
              </>
            )}

            {activeType === "whatsapp" && (
              <>
                <label>
                  <span>Phone number with country code (optional)</span>
                  <input type="tel" value={phone} onChange={event => {
                    setPhone(event.target.value);
                    invalidateLink();
                  }} maxLength={24} placeholder="+91 98765 43210" />
                </label>
                <label>
                  <span>Message</span>
                  <textarea value={whatsAppMessage} onChange={event => {
                    setWhatsAppMessage(event.target.value);
                    invalidateLink();
                  }} maxLength={4000} rows={5} placeholder="Write the message to prefill in WhatsApp." required />
                </label>
              </>
            )}

            {activeType === "upi" && (
              <>
                <label>
                  <span>Payee UPI ID</span>
                  <input value={payeeVpa} onChange={event => {
                    setPayeeVpa(event.target.value);
                    invalidateLink();
                  }} maxLength={320} placeholder="name@bank" required />
                </label>
                <label>
                  <span>Payee name (optional)</span>
                  <input value={payeeName} onChange={event => {
                    setPayeeName(event.target.value);
                    invalidateLink();
                  }} maxLength={100} placeholder="Recipient or business name" />
                </label>
                <label>
                  <span>Amount in INR (optional)</span>
                  <input type="number" min="0.01" step="0.01" value={amount} onChange={event => {
                    setAmount(event.target.value);
                    invalidateLink();
                  }} placeholder="0.00" />
                </label>
                <label>
                  <span>Payment note (optional)</span>
                  <input value={upiNote} onChange={event => {
                    setUpiNote(event.target.value);
                    invalidateLink();
                  }} maxLength={80} placeholder="What is this payment for?" />
                </label>
              </>
            )}

            <button type="submit" className="attendance-save-button">Create link</button>
          </form>

          {error && <p className="action-links-error" role="alert">{error}</p>}
          {status && <p className="action-links-status" role="status">{status}</p>}

          {link && (
            <section className="action-links-preview" aria-label="Generated action link">
              <label>
                <span>Generated link</span>
                <textarea value={link} readOnly rows={3} onFocus={event => event.currentTarget.select()} />
              </label>
              <div className="action-links-actions">
                <button type="button" className="attendance-save-button" onClick={() => void copyLink()}>Copy link</button>
                <a className="action-links-open" href={link} target="_blank" rel="noopener noreferrer">
                  Open in {activeType === "email" ? "Gmail" : activeType === "whatsapp" ? "WhatsApp" : "UPI app"} <span aria-hidden="true">↗</span>
                </a>
              </div>
            </section>
          )}

          <p className="action-links-note">
            Links only prefill an app. Kortexa does not send emails, WhatsApp messages, or payments. Check the recipient and details in the app before confirming.
          </p>
        </div>
      </section>
    </div>
  );
}
