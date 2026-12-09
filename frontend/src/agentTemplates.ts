export type WorkspaceMode = "student" | "family";

export interface AgentTemplate {
  id: string;
  title: string;
  icon: string;
  description: string;
  prompt: string;
}

const studentTemplates: AgentTemplate[] = [
  { id: "attendance", title: "Attendance Guard", icon: "◷", description: "Check attendance with local deterministic math.", prompt: "Check my attendance if I attended [attended] out of [total] classes" },
  { id: "cgpa", title: "CGPA Predictor", icon: "◈", description: "Estimate the credits needed for your target CGPA.", prompt: "Current CGPA: [x], completed credits: [y], target CGPA: [z], remaining credits: [w]" },
  { id: "concept", title: "3NF / Concept Card", icon: "▤", description: "Learn a concept with compact definition, rule, and example cards.", prompt: "Explain [topic] in [subject] with a simple example" },
  { id: "exam-ranker", title: "Exam Sniper / PYQ Ranker", icon: "◎", description: "Rank likely questions in concise VIVA blocks.", prompt: "Rank the top 5 high-probability exam questions for [subject/unit] in compact VIVA| blocks" },
  { id: "debugger", title: "Code Debugger", icon: "⌘", description: "Find a bug and return a minimal CODE fix.", prompt: "Find the bug and output only the minimal CODE| fix:\n\n[paste code]" },
];

const personalTemplates: AgentTemplate[] = [
  { id: "expense", title: "UPI / Expense Parser", icon: "₹", description: "Parse a pasted bank or UPI message locally.", prompt: "Parse expense: [paste UPI/bank SMS]" },
  { id: "split-bill", title: "Split-Bill Settler", icon: "⇄", description: "Work out a fair settlement from shared expenses.", prompt: "Split expenses: [Name paid X, Name paid Y]" },
  { id: "daily-brief", title: "7:30 AM Daily Brief", icon: "☼", description: "Preview a concise brief for today.", prompt: "Prepare my 7:30 AM Daily Brief with today's priorities, reminders, and useful next steps." },
  { id: "quick-draft", title: "Quick Draft (Email / WhatsApp)", icon: "✎", description: "Draft a concise message you can review and send.", prompt: "Draft a concise [email/WhatsApp] message to [recipient] about [topic]" },
];

export function getAgentTemplates(mode: WorkspaceMode): AgentTemplate[] {
  return mode === "student" ? studentTemplates : personalTemplates;
}
