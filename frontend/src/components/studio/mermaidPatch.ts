const regexEscape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function safeLabel(label: string) {
  return label.trim().slice(0, 220).replace(/[\n\r]/g, " ").replace(/[<>&"|]/g, char => `#${char.charCodeAt(0)};`);
}

export function mermaidNodePatch(source: string, id: string, label: string) {
  if (!/^[a-zA-Z_][\w-]*$/.test(id) || !label.trim()) return;
  // Match the declaration, so subsequent references to this node stay intact.
  const node = new RegExp(`(?<![\\w-])${regexEscape(id)}(?![\\w-])\\s*(?:\\[\\[|\\(\\[|\\[\\(|\\(\\(|\\{\\{|\\[|\\(|\\{)`, "g");
  const matches = [...source.matchAll(node)].filter(match => !source.slice(source.lastIndexOf("\n", match.index) + 1, match.index).trimStart().startsWith("%%"));
  if (matches.length !== 1) return;
  const match = matches[0];
  const opening = match[0].match(/[\[({]+$/)?.[0] ?? "";
  const closing = [...opening].reverse().map(char => ({ "[": "]", "(": ")", "{": "}" })[char]).join("");
  const payload = source.slice(match.index + match[0].length);
  const body = new RegExp(`^(?:"[^"\\r\\n]*"|[^\\r\\n]*?)${regexEscape(closing)}`).exec(payload);
  if (!body) return;
  return { before: match[0] + body[0], after: `${match[0]}"${safeLabel(label)}"${closing}` };
}

export function mermaidEdgePatch(source: string, id: string, label: string) {
  if (!/^[a-zA-Z_][\w-]*$/.test(id) || !label.trim()) return;
  const needle = new RegExp(`(?<![\\w-])${regexEscape(id)}@(?:-->|-.->|==>)\\|[^|\\r\\n]*\\|`, "g");
  const matches = [...source.matchAll(needle)];
  if (matches.length !== 1) return;
  const before = matches[0][0];
  return { before, after: before.slice(0, before.indexOf("|") + 1) + safeLabel(label) + "|" };
}
