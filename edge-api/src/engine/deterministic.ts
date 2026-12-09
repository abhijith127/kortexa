import type { Database } from "../gates";
import { solveArithmeticPrompt, convertUnitPrompt } from "../gates/deterministic";

export async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function deterministicPrePass(db: Database, prompt: string, repoHash: string, userId: number, mode: string, allowCache = true) {
  const arithmetic = solveArithmeticPrompt(prompt);
  const output = arithmetic === null ? convertUnitPrompt(prompt) : `AIM|${prompt.trim()} = ${arithmetic}`;
  if (output) return { output, provider: "deterministic" as const };
  if (!allowCache) return {};
  // Preserve case and spacing inside code. The JSON tuple separates hash fields.
  const key = await sha256(JSON.stringify([repoHash, prompt.trim().replace(/\r\n/g, "\n"), mode]));
  const { rows } = await db.query("SELECT payload FROM prompt_cache WHERE user_id = ? AND cache_key = ? AND created_at >= datetime('now', '-7 days')", [userId, key]).catch(() => ({ rows: [] }));
  return { key, cached: rows[0]?.payload as string | undefined };
}
