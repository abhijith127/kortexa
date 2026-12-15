const blockPattern = /<<<<<<< SEARCH[ \t]*\r?\n([\s\S]*?)\r?\n?=======[ \t]*\r?\n([\s\S]*?)\r?\n?>>>>>>> REPLACE/g;

/** Find `search` in `content` exactly once: exact text first, then ignoring trailing spaces, then ignoring indentation. */
function locate(content: string, search: string): { start: number; end: number; indent?: string } | null {
  const exact = content.indexOf(search);
  if (exact >= 0) return content.indexOf(search, exact + 1) >= 0 ? null : { start: exact, end: exact + search.length };

  const lines = content.split("\n");
  const wanted = search.replace(/\n+$/, "").split("\n");
  const offsets: number[] = [];
  let offset = 0;
  for (const line of lines) { offsets.push(offset); offset += line.length + 1; }
  for (const normalise of [(line: string) => line.trimEnd(), (line: string) => line.trim()]) {
    const target = wanted.map(normalise);
    const hits: number[] = [];
    for (let i = 0; i + target.length <= lines.length; i++) {
      if (target.every((line, j) => normalise(lines[i + j]) === line)) hits.push(i);
    }
    if (hits.length > 1) return null;
    if (hits.length === 1) {
      const first = hits[0];
      const last = first + target.length - 1;
      const indent = /^\s*/.exec(lines[first])?.[0] ?? "";
      return { start: offsets[first], end: offsets[last] + lines[last].length, indent };
    }
  }
  return null;
}

/** Re-indent a replacement so its first line lines up with the code it replaces. */
function reindent(replacement: string, indent: string): string {
  const lines = replacement.split("\n");
  const own = /^\s*/.exec(lines.find(line => line.trim()) ?? "")?.[0] ?? "";
  if (own === indent) return replacement;
  return lines.map(line => line.startsWith(own) ? indent + line.slice(own.length) : line).join("\n");
}

export function applySearchReplace(source: string, response: string): { content: string; patch: string } {
  // Models often fence each block or add a sentence around them; keep only the blocks.
  const cleaned = response.replace(/^```[^\n]*$/gm, "").trim();
  const blocks = [...cleaned.matchAll(blockPattern)];
  if (!blocks.length) throw new Error("Expected SEARCH/REPLACE patch blocks only.");
  const patch = blocks.map(block => block[0]).join("\n");
  let content = source;
  for (const [, search, replacement] of blocks) {
    if (!search.trim()) throw new Error("Each SEARCH block must match exactly one place.");
    const place = locate(content, search);
    if (!place) throw new Error("Each SEARCH block must match exactly one place.");
    const text = place.indent === undefined ? replacement : reindent(replacement, place.indent);
    content = content.slice(0, place.start) + text + content.slice(place.end);
  }
  return { content, patch };
}
