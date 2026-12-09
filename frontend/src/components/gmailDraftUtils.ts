export type EmailDraftKind = "new" | "follow-up" | "meeting" | "leave" | "thanks" | "reply";
export type EmailTone = "professional" | "friendly" | "formal" | "concise";

export interface EmailDraftInput {
  kind: EmailDraftKind;
  tone: EmailTone;
  recipientName: string;
  details: string;
  signature: string;
  subject: string;
}

export interface GeneratedEmailDraft {
  subject: string;
  body: string;
}

export interface EmailTriageResult {
  label: string;
  priority: "High" | "Normal" | "Low";
  suggestion: string;
}

const defaultSubjects: Record<EmailDraftKind, string> = {
  new: "A quick note",
  "follow-up": "Following up",
  meeting: "Meeting request",
  leave: "Leave request",
  thanks: "Thank you",
  reply: "Re: Your message",
};

export function buildEmailDraft(input: EmailDraftInput): GeneratedEmailDraft {
  const details = input.details.trim();
  if (!details) throw new Error("Add a few details before generating a draft.");

  const recipientName = input.recipientName.trim();
  const greetingName = recipientName || (input.tone === "formal" ? "Sir or Madam" : "there");
  const greeting = input.tone === "formal" ? `Dear ${greetingName},` : `Hi ${greetingName},`;
  const closing = input.tone === "formal" ? "Sincerely," : input.tone === "friendly" ? "Thanks," : "Best,";
  const bodyText = getBodyText(input.kind, details, input.tone);
  const signature = input.signature.trim() || "Your name";
  let subject = input.subject.trim().replace(/\s+/g, " ");
  if (!subject) subject = defaultSubjects[input.kind];
  if (input.kind === "reply" && !/^re:/i.test(subject)) subject = `Re: ${subject}`;

  return {
    subject,
    body: `${greeting}\n\n${bodyText}\n\n${closing}\n${signature}`,
  };
}

function getBodyText(kind: EmailDraftKind, details: string, tone: EmailTone): string {
  switch (kind) {
    case "follow-up":
      return `I’m following up regarding ${details}. Could you please share any updates when convenient?`;
    case "meeting":
      return `I’d like to arrange a meeting to discuss ${details}. Please let me know a time that works for you.`;
    case "leave":
      return `I’d like to request leave for ${details}. Please let me know if you need any additional information.`;
    case "thanks":
      return `Thank you for ${details}. I appreciate your support.`;
    case "reply":
      return `${tone === "concise" ? "Thanks for your message." : "Thank you for your message."} ${details}`;
    case "new":
      return details;
  }
}

export function buildGmailComposeUrl(
  recipient: string,
  subject: string,
  body: string,
): string {
  const url = new URL("https://mail.google.com/mail/");
  url.searchParams.set("view", "cm");
  url.searchParams.set("fs", "1");
  if (recipient.trim()) url.searchParams.set("to", recipient.trim());
  url.searchParams.set("su", subject);
  url.searchParams.set("body", body);
  return url.toString();
}

export function isValidEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function triageEmail(text: string): EmailTriageResult {
  const normalized = text.toLowerCase();
  const categories: Array<{ label: string; terms: string[] }> = [
    { label: "Security", terms: ["password", "verification code", "sign-in", "sign in", "suspicious activity", "security alert"] },
    { label: "Finance", terms: ["invoice", "payment", "receipt", "bank", "due date", "amount due"] },
    { label: "Travel", terms: ["flight", "boarding", "reservation", "booking", "hotel", "itinerary"] },
    { label: "Work", terms: ["project", "meeting", "deadline", "client", "team", "application"] },
  ];
  const category = categories.find(candidate =>
    candidate.terms.some(term => normalized.includes(term))
  );
  const isUrgent = /\b(urgent|asap|immediately|action required|overdue|today)\b/i.test(text);
  const requestsAction = /\b(please|reply|respond|confirm|review|complete|submit)\b/i.test(text);
  const priority: EmailTriageResult["priority"] = isUrgent
    ? "High"
    : requestsAction
      ? "Normal"
      : "Low";

  let suggestion = "Review and file or respond when convenient.";
  if (category?.label === "Security") {
    suggestion = "Verify the sender independently; do not share passwords or verification codes.";
  } else if (category?.label === "Finance") {
    suggestion = "Check the sender, amount, and due date before taking any payment action.";
  } else if (category?.label === "Travel") {
    suggestion = "Check the itinerary and save any booking details or deadlines.";
  } else if (category?.label === "Work") {
    suggestion = "Review the requested action and add any deadlines to your task list.";
  } else if (requestsAction) {
    suggestion = "Review the request and decide whether a reply or follow-up is needed.";
  }

  return {
    label: category?.label ?? "General",
    priority,
    suggestion,
  };
}
