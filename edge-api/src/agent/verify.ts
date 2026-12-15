import { verifySource } from "../forge/astSlicer";

export function astQualityGate(path: string, source: string) {
  return [
    ...verifySource(path, source),
    ...(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:api[_-]?key|client[_-]?secret)\s*[:=]\s*["'][^"'\n]{20,}["']/i.test(source) ? ["Move embedded credentials to Worker secrets or environment bindings."] : []),
    ...(/^\s*\/\/\s*(?:TODO\b|\.\.\.\s*existing code\b)/im.test(source) ? ["Remove generated placeholder comments."] : []),
  ].slice(0, 6).map(line => line.replace(/\s+/g, " ").slice(0, 240));
}

export async function executeVerifyAndRepairLoop(
  path: string,
  generate: (diagnostics: string[]) => Promise<{ content: string; patch?: string }>,
  check: (candidate: Record<string, string>) => Promise<{ passed: boolean; errorDigest: string[]; stage: string; badge: string }> = async files => {
    const errorDigest = astQualityGate(path, files[path]);
    return { passed: !errorDigest.length, errorDigest, stage: "in-isolate", badge: "In-Isolate Verified (Bridge Offline)" };
  },
) {
  const diagnostics: string[][] = [];
  let verification;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const change = await generate(diagnostics.at(-1) ?? []);
      verification = await check({ [path]: change.content });
      if (verification.passed) return { change, diagnostics, verification, attempts: attempt + 1 };
      diagnostics.push(verification.errorDigest);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`Forge attempt ${attempt + 1} for ${path} failed: ${reason}`);
      // A provider/network failure will not be fixed by asking the model again: stop early.
      if (!/SEARCH|REPLACE|match|patch|valid file/i.test(reason)) { diagnostics.push([`Provider error: ${reason.slice(0, 200)}`]); break; }
      diagnostics.push(["Generate a valid file or unique exact SEARCH/REPLACE blocks against the original source."]);
    }
  }
  return { diagnostics, verification, attempts: 4 };
}
