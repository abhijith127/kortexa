/** Central provider endpoints, secret names and token pool access for the edge API. */
export const PROVIDER_ENDPOINTS = {
  groq: "https://api.groq.com/openai/v1",
  google: "https://generativelanguage.googleapis.com/v1beta",
  mistral: "https://api.mistral.ai/openai/v1",
  cerebras: "https://api.cerebras.ai/v1",
  sambanova: "https://api.sambanova.ai/v1",
  githubModels: "https://models.inference.ai.azure.com",
  cohere: "https://api.cohere.com/compatibility/v1",
  huggingFace: "https://router.huggingface.co/v1",
  nvidia: "https://integrate.api.nvidia.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
  requesty: "https://router.requesty.ai/v1",
  freeLlmProxy: "http://127.0.0.1:4000/v1",
  cloudflareFlux: "@cf/black-forest-labs/flux-1-schnell",
} as const;

/** Provider credential bindings used by both the router and verification tooling. */
export const PROVIDER_TOKEN_NAMES = {
  groq: "GROQ_API_KEYS",
  google: "GEMINI_API_KEYS",
  mistral: "MISTRAL_API_KEYS",
  cerebras: "CEREBRAS_API_KEYS",
  sambanova: "SAMBANOVA_API_KEYS",
  githubModels: "GITHUB_MODELS_TOKENS",
  cohere: "COHERE_API_KEYS",
  huggingFace: "HF_API_TOKENS",
  nvidia: "NVIDIA_NIM_API_KEYS",
  openrouter: "OPENROUTER_API_KEYS",
  requesty: "REQUESTY_API_KEYS",
  freeLlmProxy: "FREELLM_API_TOKENS",
} as const;

/** Default model IDs for providers that implement the OpenAI-compatible API. */
export const PROVIDER_DEFAULT_MODELS = {
  // Groq retired llama-3.1-8b-instant in August 2026; use its documented successor.
  groq: "openai/gpt-oss-20b",
  google: "gemini-2.0-flash",
  cerebras: "llama3.1-8b",
  sambanova: "Meta-Llama-3.1-8B-Instruct",
  githubModels: "Meta-Llama-3.1-8B-Instruct",
  cohere: "command-r-08-2024",
  huggingFace: "meta-llama/Llama-3.1-8B-Instruct",
  openrouter: "openrouter/free",
  nvidia: "nvidia/nemotron-3.5-lightning-30b-a3b",
  requesty: "google/gemma-4-31b-it",
} as const;

/** Return a trimmed provider URL without trailing slashes. */
export function normalizeProviderUrl(value: unknown, fallback: string): string {
  const candidate = typeof value === "string" && value.trim() ? value.trim() : fallback.trim();
  return candidate.replace(/\/+$/, "");
}

export const PROVIDER_LEGACY_TOKEN_NAMES: Record<string, readonly string[]> = {
  GROQ_API_KEYS: ["GROQ_API_KEY", "GROQ_API_KEY_POOL"],
  GEMINI_API_KEYS: ["GOOGLE_AI_STUDIO_KEY", "GOOGLE_AI_STUDIO_KEY_POOL", "GEMINI_API_KEY"],
  MISTRAL_API_KEYS: ["MISTRAL_API_KEY", "MISTRAL_API_KEY_POOL"],
  CEREBRAS_API_KEYS: ["CEREBRAS_API_KEY", "CEREBRAS_API_KEY_POOL"],
  NVIDIA_NIM_API_KEYS: ["NVIDIA_NIM_API_KEY", "NVIDIA_NIM_API_KEY_POOL"],
  OPENROUTER_API_KEYS: ["OPENROUTER_API_KEY", "OPENROUTER_API_KEY_POOL"],
  REQUESTY_API_KEYS: ["REQUESTY_API_KEY", "REQUESTY_API_KEY_POOL"],
  FREELLM_API_TOKENS: ["FREELLM_API_KEY", "FREELLM_API_KEY_POOL"],
  SAMBANOVA_API_KEYS: [],
  GITHUB_MODELS_TOKENS: [],
  COHERE_API_KEYS: [],
  HF_API_TOKENS: [],
};

export type TokenEnvironment = Record<string, unknown>;

export function getConfigValue(env: TokenEnvironment, name: string): string | undefined {
  const value = env[name];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** Accept comma/newline separated pools as well as the original singular binding. */
export function getTokenPool(env: TokenEnvironment, name: string): string[] {
  const aliases = PROVIDER_LEGACY_TOKEN_NAMES[name] || [];
  const configured = [`${name}_POOL`, name, ...aliases]
    .map(binding => getConfigValue(env, binding))
    .find(Boolean) || "";
  return configured
    .split(/[\n,]/)
    .map(token => token.trim())
    .filter(Boolean);
}

export function getToken(env: TokenEnvironment, name: string): string | undefined {
  return getTokenPool(env, name)[0];
}
