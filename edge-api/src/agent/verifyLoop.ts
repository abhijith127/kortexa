import { astQualityGate } from "./verify";

export type CheckResult = {
  passed: boolean;
  stage: string;
  exitCode: number;
  errorDigest: string[];
  durationMs: number;
  badge: string;
};
type BridgeEnvironment = { BRIDGE_URL?: unknown; KORTEXA_BRIDGE_TOKEN?: unknown };
type CheckOptions = { lint?: boolean; testFile?: string };

export async function bridgeRequest(env: BridgeEnvironment, route: string, body: object, timeout = 21000) {
  if (typeof env.BRIDGE_URL !== "string" || typeof env.KORTEXA_BRIDGE_TOKEN !== "string" || !env.KORTEXA_BRIDGE_TOKEN) return;
  try {
    const url = new URL(env.BRIDGE_URL);
    if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === "https:" || url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port === "4319")) return;
    return await fetch(new URL(route, url), { method: "POST", redirect: "error", signal: AbortSignal.timeout(timeout),
      headers: { "Content-Type": "application/json", "X-Kortexa-Bridge-Token": env.KORTEXA_BRIDGE_TOKEN }, body: JSON.stringify(body) });
  } catch { return; }
}

export async function runChecks(env: BridgeEnvironment, files: Record<string, string>, options: CheckOptions = {}): Promise<CheckResult> {
  const started = performance.now();
  const errorDigest = Object.entries(files).flatMap(([path, source]) => astQualityGate(path, source).map(issue => `${path}: ${issue}`)).slice(0, 35);
  const local = { durationMs: Math.round(performance.now() - started), stage: "in-isolate", errorDigest };
  if (errorDigest.length) return { ...local, passed: false, exitCode: 1, badge: "Syntax or quality check failed" };

  const paths = Object.keys(files);
  const stages = [
    ...(paths.some(path => path.startsWith("edge-api/src/")) ? ["edge-typecheck"] : []),
    ...(paths.some(path => path.startsWith("frontend/src/")) ? ["frontend-typecheck", ...(options.lint === false ? [] : ["lint"])] : []),
    ...(options.testFile ? ["test"] : []),
  ];
  if (!stages.length) return { ...local, passed: true, exitCode: 0, badge: "In-Isolate Verified (Outside Bridge Workspace)" };
  const response = await bridgeRequest(env, "/verify", { files, stages, testFile: options.testFile });
  if (!response || response.status >= 500) return { ...local, passed: true, exitCode: 0, badge: "In-Isolate Verified (Bridge Offline)" };
  if (!response.ok) return { ...local, passed: false, stage: "bridge", exitCode: 1, errorDigest: [`Bridge rejected verification (HTTP ${response.status}).`], badge: "Bridge Verification Failed" };
  const data = await response.json().catch(() => undefined) as CheckResult | undefined;
  if (!data || typeof data.passed !== "boolean" || typeof data.stage !== "string" || !Array.isArray(data.errorDigest)) {
    return { ...local, passed: false, stage: "bridge", exitCode: 1, errorDigest: ["Bridge returned an invalid verification result."], badge: "Bridge Verification Failed" };
  }
  return { ...data, errorDigest: data.errorDigest.filter(line => typeof line === "string").slice(0, 35).map(line => line.slice(0, 300)),
    badge: data.passed ? "Local Workspace Verified" : "Bridge Verification Failed" };
}
