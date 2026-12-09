import { extractSymbols } from "../forge/astSlicer";

export function buildRankedRepoMap(files: Record<string, string>, query: string) {
  const terms = new Set(query.toLowerCase().match(/[a-z_][a-z_0-9]{2,}/g) ?? []);
  const rank = (line: string) => [...terms].filter(term => line.toLowerCase().includes(term)).length;
  return Object.entries(files).flatMap(([path, source]) => {
    const symbols = path.endsWith(".sql")
      ? [...source.matchAll(/CREATE\s+(?:TABLE|VIEW)\s+(?:IF NOT EXISTS\s+)?([\w".]+)[\s\S]{0,500}?(?:;|$)/gi)].map(match => match[0])
      : extractSymbols(path, source);
    return symbols.filter(Boolean).map(symbol => `${path}: ${symbol.trim()}`);
  }).map(line => ({ line, score: rank(line) }))
    .sort((a, b) => b.score - a.score || a.line.localeCompare(b.line))
    .map(item => item.line).join("\n").slice(0, 6800);
}
