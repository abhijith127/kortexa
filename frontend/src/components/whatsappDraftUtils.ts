export type WhatsAppMessageKind = "new" | "follow-up" | "event" | "thanks" | "announcement";
export type WhatsAppTone = "friendly" | "professional" | "formal" | "concise";

export interface WhatsAppDraftInput {
  kind: WhatsAppMessageKind;
  tone: WhatsAppTone;
  recipientName: string;
  details: string;
  signature: string;
}

export function buildWhatsAppMessage(input: WhatsAppDraftInput): string {
  const details = input.details.trim();
  if (!details) throw new Error("Add a few details before creating a message.");

  const recipientName = input.recipientName.trim();
  const greetingName = recipientName || "there";
  const greeting = input.tone === "formal"
    ? `Hello ${greetingName},`
    : input.tone === "concise"
      ? ""
      : `Hi ${greetingName},`;
  const content = getMessageContent(input.kind, details);
  const signature = input.signature.trim();
  const closing = input.tone === "friendly" ? "Thanks!" : input.tone === "formal" ? "Regards," : "";

  return [greeting, content, closing, signature].filter(Boolean).join("\n\n");
}

export function buildWhatsAppReminder(
  recipientName: string,
  reminder: string,
  localDateTime: string,
  tone: WhatsAppTone,
): string {
  const details = reminder.trim();
  const date = new Date(localDateTime);
  if (!details) throw new Error("Describe what the reminder is for.");
  if (!localDateTime || !Number.isFinite(date.getTime())) {
    throw new Error("Choose a valid date and time for the reminder.");
  }

  const greetingName = recipientName.trim() || "there";
  const greeting = tone === "concise"
    ? ""
    : tone === "formal"
      ? `Hello ${greetingName},`
      : `Hi ${greetingName},`;
  const scheduledAt = date.toLocaleString();
  const message = `Reminder: ${details} — planned for ${scheduledAt}.`;
  const closing = tone === "friendly" ? "Thanks!" : tone === "formal" ? "Regards," : "";
  return [greeting, message, closing].filter(Boolean).join("\n\n");
}

export function isValidWhatsAppPhone(value: string): boolean {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (!compact) return true;
  if (!/^\+?\d+$/.test(compact)) return false;
  if (!compact.startsWith("+") && !compact.startsWith("00")) return false;
  const digits = compact.replace(/\D/g, "").replace(/^00/, "");
  return digits.length >= 8 && digits.length <= 15;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  if (!isValidWhatsAppPhone(phone)) {
    throw new Error("Start the phone number with + or 00, then include its country code.");
  }
  const compact = phone.trim().replace(/[\s().-]/g, "");
  const digits = compact.replace(/\D/g, "").replace(/^00/, "");
  const url = new URL("https://wa.me/");
  if (digits) url.pathname = `/${digits}`;
  url.searchParams.set("text", message);
  return url.toString();
}

function getMessageContent(kind: WhatsAppMessageKind, details: string): string {
  switch (kind) {
    case "follow-up":
      return `Just following up about ${details}. Let me know when you have a chance.`;
    case "event":
      return `I’d like to invite you to ${details}. Hope you can make it!`;
    case "thanks":
      return `Thank you for ${details}. I really appreciate it.`;
    case "announcement":
    case "new":
      return details;
  }
}
