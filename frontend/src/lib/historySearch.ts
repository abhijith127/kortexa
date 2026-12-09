import type { Conversation } from "../App";

const related = [
  ["expense", "budget", "spending", "payment", "upi"],
  ["study", "learn", "revise", "revision", "practice"],
  ["exam", "test", "quiz", "pyq"],
  ["grade", "gpa", "cgpa", "credit"],
  ["fix", "debug", "error", "bug", "repair"],
  ["schedule", "calendar", "agenda", "plan"],
];

export function searchHistory(conversations: Conversation[], query: string): Conversation[] {
  const phrase = query.trim().toLowerCase();
  if (!phrase) return conversations;
  const tokens = [...new Set(phrase.match(/[\p{L}\p{N}]+/gu) ?? [])];
  const alternatives = tokens.map(token => related.find(group => group.includes(token)) ?? [token]);
  return conversations.map(conversation => {
    const title = conversation.title.toLowerCase();
    const content = (conversation.rollingSummary ?? "") + " " + conversation.turns.map(turn => turn.prompt + " " + turn.output).join(" ");
    const terms = new Set(content.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
    const coverage = alternatives.reduce((score, group) => score + (group.some(term => terms.has(term) || title.includes(term)) ? 1 : 0), 0);
    return { conversation, score: (title.includes(phrase) ? 5 : 0) + coverage };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).map(item => item.conversation);
}
