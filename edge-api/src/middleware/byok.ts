import type { Context } from "hono";
import type { ModelProvider } from "../gates/freeLLMRouter";

const providers = {
  google: { type: "google", baseUrl: "https://generativelanguage.googleapis.com/v1beta", models: ["gemini-2.5-flash"] },
  groq: { type: "groq", baseUrl: "https://api.groq.com/openai/v1", models: ["llama-3.3-70b-versatile"] },
  cerebras: { type: "openai", baseUrl: "https://api.cerebras.ai/v1", models: ["gpt-oss-120b"] },
  mistral: { type: "openai", baseUrl: "https://api.mistral.ai/v1", models: ["mistral-small-latest"] },
  openrouter: { type: "openrouter", baseUrl: "https://openrouter.ai/api/v1", models: ["openrouter/free"] },
  requesty: { type: "openai", baseUrl: "https://router.requesty.ai/v1", models: ["openai/gpt-4o-mini"] },
  anthropic: { type: "anthropic", baseUrl: "https://api.anthropic.com/v1", models: ["claude-haiku-4-5"] },
} satisfies Record<string, Pick<ModelProvider, "type" | "baseUrl" | "models">>;

export function readBYOK(c: Context): ModelProvider | null {
  const provider = c.req.header("X-BYOK-Provider")?.trim().toLowerCase();
  const key = c.req.header("X-BYOK-Key")?.trim();
  if (!provider && !key) return null;
  if (!provider || !key || key.length > 1024 || !Object.hasOwn(providers, provider)) throw new Error("Invalid BYOK provider or key.");
  return { ...providers[provider as keyof typeof providers], id: provider, name: provider, apiKey: key, isBYOK: true };
}
