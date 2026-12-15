import { Hono } from "hono";
import { readBYOK } from "./byok";

/** Checks a BYOK key with a free "list models" call. The key is used for this one request and never stored or logged. */
export const byokTestRouter = new Hono();

export function testRequest(provider: { type: string; baseUrl?: string; apiKey?: string }): { url: string; headers: Record<string, string> } {
  const base = provider.baseUrl ?? "";
  const key = provider.apiKey ?? "";
  if (provider.type === "google") return { url: `${base}/models?pageSize=1`, headers: { "x-goog-api-key": key } };
  if (provider.type === "anthropic") return { url: `${base}/models?limit=1`, headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } };
  return { url: `${base}/models`, headers: { Authorization: `Bearer ${key}` } };
}

export function explain(status: number): string {
  if (status === 401 || status === 403) return "The provider rejected this key. Check that you copied all of it and that it is for this provider.";
  if (status === 429) return "The key works, but the provider says it is out of quota right now.";
  if (status >= 500) return "The provider is having trouble right now. Try again in a moment.";
  return `The provider answered with an unexpected status (${status}).`;
}

byokTestRouter.post("/", async c => {
  let provider;
  try { provider = readBYOK(c); } catch { return c.json({ ok: false, message: "Choose a provider and paste a key first." }, 400); }
  if (!provider) return c.json({ ok: false, message: "Choose a provider and paste a key first." }, 400);
  const { url, headers } = testRequest(provider);
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (response.ok || response.status === 429) return c.json({ ok: true, message: response.ok ? "This key works." : explain(429) });
    return c.json({ ok: false, message: explain(response.status) });
  } catch {
    return c.json({ ok: false, message: "Could not reach the provider. Check your connection and try again." });
  }
});
