import { buildRankedRepoMap } from "../context/repoMap";
import { checkEditPermission } from "./permissions";

export type WorkspaceFiles = Record<string, string>;
export const tokenEstimate = (value: string) => Math.ceil(new TextEncoder().encode(value).length / 4);
const validPath = (path: string) => /^[\w.-]+(?:\/[\w.-]+)*$/.test(path) && !path.split("/").some(part => part === "." || part === "..");
export function parseWorkspaceFiles(input: unknown): WorkspaceFiles | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const pairs = Object.entries(input);
  if (pairs.length > 40 || pairs.some(([path, contents]) => !validPath(path) || typeof contents !== "string" || contents.length > 30000 || checkEditPermission(path) !== "Allow")) return;
  return Object.fromEntries(pairs);
}

export function buildContext(prompt: string, files: WorkspaceFiles, rules: string, preset: string, memory: { id: string; content: string }[]) {
  const presetRules = preset === "student_lab" ? "Show derivations, rubric criteria, and viva checks." : preset === "agency_client"
    ? "Respect client scope, brand rules, and QA requirements." : "";
  const ruleContext = [presetRules, rules || files["KORTEXA.md"] || files["CLAUDE.md"] || files[".cursorrules"] || ""].join("\n").trim().slice(0, 4500);
  const mentions: { source: string; content: string }[] = [];
  for (const [, kind, query] of [...prompt.matchAll(/@(file|folder|symbol|recall):(?:"([^"\n]+)"|([^\s]+))/g)].slice(0, 8).map(match => [match[0], match[1], match[2] ?? match[3]])) {
    if (kind === "file" && Object.hasOwn(files, query)) mentions.push({ source: query, content: files[query].slice(0, 1600) });
    if (kind === "folder") mentions.push({ source: query, content: Object.keys(files).filter(path => path.startsWith(query.replace(/\/$/, "") + "/")).slice(0, 30).join("\n") });
    if (kind === "symbol") mentions.push({ source: "Repository symbol index", content: buildRankedRepoMap(files, query).split("\n").filter(line => line.includes(query)).slice(0, 8).join("\n") });
    if (kind === "recall") mentions.push(...memory.filter(item => item.content.toLowerCase().includes(query.toLowerCase())).slice(0, 4).map(item => ({ source: `Memory ${item.id}`, content: item.content.slice(0, 500) })));
  }
  return { rules: ruleContext, repo: buildRankedRepoMap(files, prompt), mentions };
}
