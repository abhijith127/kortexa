export function compactConversationHistory(turns: { role: string; content: string }[], maxChars = 1600) {
  const window = turns.slice(-24).map(({ role, content }) => {
    const line = content.trim().replace(/\s+/g, " ");
    return `${role === "assistant" ? "Assistant" : "User"}: ${line.slice(0, 180)}`;
  });
  return ["COMPACTED_SESSION_STATE", ...window].join("\n").slice(0, maxChars);
}
