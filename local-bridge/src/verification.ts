import { spawn } from "node:child_process";
import { cp, lstat, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

export const stages = ["edge-typecheck", "frontend-typecheck", "lint", "test"] as const;
type Stage = typeof stages[number];

export function safeCandidatePath(path: string) {
  const code = /^(?:frontend|edge-api)\/src\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.(?:[jt]sx?|css|mmd|sql)$/;
  return code.test(path) && !/(^|\/)(?:__tests__|fixtures)(\/|$)|\.(?:test|spec)\.[jt]sx?$/.test(path);
}

export function runCommand(command: string, args: string[], cwd: string, milliseconds: number) {
  return new Promise<{ exitCode: number; output: string; timedOut: boolean }>(resolveResult => {
    let output = "";
    let timedOut = false;
    const child = spawn(command, args, { cwd, shell: false, detached: process.platform !== "win32",
      env: { PATH: process.env.PATH, CI: "1", FORCE_COLOR: "0", HOME: cwd }, stdio: ["ignore", "pipe", "pipe"] });
    const collect = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-90000); };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    child.once("error", error => collect(Buffer.from(error.message)));
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid && process.platform !== "win32") {
        try { process.kill(-child.pid, "SIGKILL"); } catch { /* Already exited. */ }
      } else child.kill("SIGKILL");
    }, Math.max(1, milliseconds));
    child.once("close", code => {
      clearTimeout(timer);
      resolveResult({ exitCode: timedOut ? 124 : code ?? 1, output, timedOut });
    });
  });
}

const excluded = /^(?:\.git|node_modules|dist|\.wrangler|\.env(?:\..*)?|\.dev\.vars(?:\..*)?|\.mcp\.json|\.npmrc|\.ssh|coverage|credentials(?:\.json)?|.*\.(?:pem|key|p12|pfx))$/i;
const commands = {
  "edge-typecheck": ["--filter", "edge-api", "typecheck"],
  "frontend-typecheck": ["--filter", "frontend", "typecheck"],
  lint: ["--filter", "frontend", "lint"],
};
export async function verifyWorkspace(root: string, request: { files: Record<string, string>; stages: Stage[]; testFile?: string }) {
  const started = performance.now();
  const duration = () => Math.round(performance.now() - started);
  const scratch = await mkdtemp(join(tmpdir(), "kortexa-verify-"));
  try {
    for (const item of ["package.json", "pnpm-workspace.yaml", "frontend", "edge-api", "db"]) {
      const input = join(root, item);
      await cp(input, join(scratch, item), { recursive: true, filter: async path => !excluded.test(basename(path)) && !(await lstat(path)).isSymbolicLink() });
    }
    for (const folder of ["", "frontend", "edge-api"]) {
      const dependencies = join(root, folder, "node_modules");
      await symlink(await realpath(dependencies), join(scratch, folder, "node_modules"), "dir");
    }
    for (const [path, content] of Object.entries(request.files)) {
      if (!safeCandidatePath(path)) throw new Error("Candidate path is outside the allowed source tree.");
      const target = resolve(scratch, path);
      if (!relative(scratch, target) || !target.startsWith(scratch + sep)) throw new Error("Candidate path escaped verification workspace.");
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content, "utf8");
    }
    const tested = request.testFile;
    if (request.stages.includes("test")) {
      if (!tested || !/^(?:frontend|edge-api)\/(?:[\w-]+\/)*[\w.-]+\.(?:test|spec)\.[jt]sx?$/.test(tested)) throw new Error("Select a targeted workspace test file.");
      const testPath = await realpath(join(scratch, tested));
      if (!testPath.startsWith(scratch + sep)) throw new Error("Test file is outside the isolated workspace.");
    }
    for (const stage of request.stages) {
      const args = stage === "test" ? ["exec", "vitest", "run", tested!] : commands[stage];
      const result = await runCommand("pnpm", args, scratch, 20000 - duration());
      if (result.exitCode !== 0) {
        const lines = result.output.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/)
          .map(line => line.trim().replaceAll(scratch + sep, "").slice(0, 300)).filter(Boolean);
        const actionable = lines.filter(line => /error|fail|assert|expected|received|not found|^at |\(\d+,\d+\)|^✖/i.test(line));
        return { passed: false, stage, exitCode: result.exitCode,
          errorDigest: result.timedOut ? ["Verification exceeded the 20-second deadline."] : [...new Set(actionable.length ? actionable : lines)].slice(0, 35), durationMs: duration() };
      }
    }
    return { passed: true, stage: request.stages.at(-1), exitCode: 0, errorDigest: [], durationMs: duration() };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
