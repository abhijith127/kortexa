export function applySearchReplace(source: string, response: string): { content: string; patch: string } {
  const patch = response.trim().replace(/^```[^\n]*\n|\n```$/g, "");
  const blocks = [...patch.matchAll(/^<<<<<<< SEARCH\r?\n([\s\S]*?)\r?\n=======\r?\n([\s\S]*?)\r?\n>>>>>>> REPLACE$/gm)];
  if (!blocks.length || patch.replace(/^<<<<<<< SEARCH\r?\n[\s\S]*?\r?\n=======\r?\n[\s\S]*?\r?\n>>>>>>> REPLACE$/gm, "").trim()) {
    throw new Error("Expected SEARCH/REPLACE patch blocks only.");
  }
  let content = source;
  for (const [, search, replacement] of blocks) {
    const index = content.indexOf(search);
    if (!search || index < 0 || content.indexOf(search, index + 1) >= 0) throw new Error("Each SEARCH block must match exactly one place.");
    content = content.slice(0, index) + replacement + content.slice(index + search.length);
  }
  return { content, patch };
}
