import { getConfigValue, getTokenPool, PROVIDER_ENDPOINTS, PROVIDER_TOKEN_NAMES, type TokenEnvironment } from "../config/tokens";
import type { Database } from "../gates";

type Alias = "kortexa-vision" | "kortexa-audio" | "kortexa-image";
type Result = { output: string; tokens?: number };
type Attempt = { provider: string; model: string; slot?: number; run: () => Promise<Result> };
type MediaEnvironment = TokenEnvironment & { DB?: Database };
const cooldowns = new Map<string, number>();
const retryable = (status: number) => [401, 403, 404, 408, 429].includes(status) || status >= 500;
class UpstreamError extends Error {
  constructor(readonly status: number) { super(`Media upstream HTTP ${status}`); }
}
export class MediaRoutingError extends Error {
  constructor(alias: Alias, readonly lastStatus?: number) {
    super(`No configured ${alias} provider completed the request.`);
  }
}
type Completion = { choices?: { message?: { content?: string } }[]; usage?: { total_tokens?: number } };

async function chain(env: MediaEnvironment, alias: Alias, chain: Attempt[], isolated = false) {
  let attempts = 0;
  let lastStatus: number | undefined;
  for (const attempt of chain) {
    const key = `${alias}:${attempt.provider}:${attempt.model}:${attempt.slot ?? 0}`;
    if (!isolated && (cooldowns.get(key) ?? 0) > Date.now()) continue;
    ++attempts;
    const started = performance.now();
    let value: Result | undefined;
    let status = 502;
    try {
      value = await attempt.run();
      if (!value.output.trim()) throw new UpstreamError(502);
      status = 200;
    } catch (error) {
      status = error instanceof UpstreamError ? error.status : 502;
      lastStatus = status;
      value = undefined;
      if (!isolated && retryable(status)) cooldowns.set(key, Date.now() + 20000);
    }
    await env.DB?.query("INSERT INTO router_telemetry (task_type,provider,model,attempts,verify_passed,total_tokens,latency_ms) VALUES (?,?,?,?,?,?,?)",
      [alias, attempt.provider, attempt.model, attempts, Number(status === 200), value?.tokens ?? null, Math.round(performance.now() - started)]).catch(() => undefined);
    if (value) return { ...value, provider: attempt.provider, model: attempt.model, attempts };
  }
  throw new MediaRoutingError(alias, lastStatus);
}

async function post<T>(url: string, key: string, body: object | FormData, google = false, timeoutMs = 12000) {
  const multipart = body instanceof FormData;
  const response = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(timeoutMs),
    headers: { ...(multipart ? {} : { "Content-Type": "application/json" }), ...(google ? { "x-goog-api-key": key } : { Authorization: `Bearer ${key}` }) },
    body: multipart ? body : JSON.stringify(body) });
  if (!response.ok) throw new UpstreamError(response.status);
  return response.json() as Promise<T>;
}
const pool = (env: MediaEnvironment, provider: keyof typeof PROVIDER_TOKEN_NAMES) => getTokenPool(env, PROVIDER_TOKEN_NAMES[provider]).slice(0, 4);
const usage = (tokens: unknown) => typeof tokens === "number" && Number.isSafeInteger(tokens) && tokens >= 0 ? tokens : undefined;
const modelSetting = (env: MediaEnvironment, binding: string, fallback: string) => getConfigValue(env, binding) ?? fallback;

export function routeVision(env: MediaEnvironment, media: string, prompt: string, history: { role: string; content: string }[], byok?: { apiKey: string; model: string }) {
  const match = /^data:(image\/[a-z0-9.+-]+|application\/pdf);base64,([a-z0-9+/=\r\n]+)$/i.exec(media);
  if (!match) throw new Error("Invalid image or PDF payload.");
  const [, mimeType, base64] = match;
  const data = base64.replace(/\s/g, "");
  const incoming = history.slice(-2).map(item => ({ role: item.role, content: item.content.slice(0, 120) }));
  const google = byok?.model ?? modelSetting(env, "GOOGLE_VISION_MODEL", "gemini-2.0-flash");
  const candidates: Attempt[] = (byok ? [byok.apiKey] : pool(env, "google")).map((key, slot) => ({
    provider: "google", model: google, slot, async run() {
      const result = await post<{ candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: { totalTokenCount?: number } }>(
        `${PROVIDER_ENDPOINTS.google}/models/${encodeURIComponent(google)}:generateContent`, key, { contents: [
          ...incoming.map(item => ({ role: item.role === "assistant" ? "model" : "user", parts: [{ text: item.content }] })),
          { role: "user", parts: [{ text: prompt }, { inlineData: { mimeType, data } }] },
        ], generationConfig: { maxOutputTokens: 500 } }, true);
      return { output: result.candidates?.[0]?.content?.parts?.map(part => part.text ?? "").join("") ?? "", tokens: usage(result.usageMetadata?.totalTokenCount) };
    },
  }));
  const fallback = (provider: "openrouter" | "groq", model: string): Attempt[] => pool(env, provider).map((key, slot) => ({
    provider, model, slot, async run() {
      const attachment = mimeType === "application/pdf" ? { type: "file", file: { filename: "document.pdf", file_data: `data:${mimeType};base64,${data}` } }
        : { type: "image_url", image_url: { url: `data:${mimeType};base64,${data}` } };
      const result = await post<Completion>(`${PROVIDER_ENDPOINTS[provider]}/chat/completions`, key,
        { model, max_tokens: 500, messages: [...incoming, { role: "user", content: [{ type: "text", text: prompt }, attachment] }] });
      return { output: result.choices?.[0]?.message?.content ?? "", tokens: usage(result.usage?.total_tokens) };
    },
  }));
  if (!byok) {
    candidates.push(...fallback("openrouter", modelSetting(env, "OPENROUTER_VISION_MODEL", "openrouter/free")));
    if (mimeType.startsWith("image/")) candidates.push(...fallback("groq", modelSetting(env, "GROQ_VISION_MODEL", "qwen/qwen3.8-27b")));
  }
  return chain(env, "kortexa-vision", candidates, Boolean(byok));
}

function audioFormat(file: File) {
  const suffix = file.name.split(".").at(-1)?.toLowerCase();
  const mime = file.type.split(";")[0].split("/").at(-1);
  return [suffix, mime === "mpeg" ? "mp3" : mime].find(value => value && /^(wav|mp3|flac|m4a|ogg|webm|aac)$/.test(value));
}

async function base64Audio(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Build one byte string so base64 padding appears only at the end.
  const chunks: string[] = [];
  for (let index = 0; index < bytes.length; index += 8192) chunks.push(String.fromCharCode(...bytes.subarray(index, index + 8192)));
  return btoa(chunks.join(""));
}

export function routeAudio(env: MediaEnvironment, file: File) {
  const fromForm = (provider: string, endpoint: string, key: string, model: string, slot: number): Attempt => ({
    provider, model, slot, async run() {
      const body = new FormData();
      body.set("file", file, file.name || "recording.webm");
      body.set("model", model);
      body.set("response_format", "json");
      const result = await post<{ text?: string; usage?: { total_tokens?: number } }>(endpoint, key, body);
      return { output: result.text ?? "", tokens: usage(result.usage?.total_tokens) };
    },
  });
  const candidates = pool(env, "groq").map((key, slot) => fromForm("groq", `${PROVIDER_ENDPOINTS.groq}/audio/transcriptions`, key, "whisper-large-v3-turbo", slot));
  const routerModel = getConfigValue(env, "OPENROUTER_AUDIO_MODEL");
  const format = audioFormat(file);
  let encoded: Promise<string> | undefined;
  if (routerModel && format) candidates.push(...pool(env, "openrouter").map((key, slot) => ({
    provider: "openrouter", model: routerModel, slot, async run() {
      encoded ??= base64Audio(file);
      const result = await post<{ text?: string; usage?: { total_tokens?: number } }>(`${PROVIDER_ENDPOINTS.openrouter}/audio/transcriptions`, key,
        { model: routerModel, input_audio: { format, data: await encoded } });
      return { output: result.text ?? "", tokens: usage(result.usage?.total_tokens) };
    },
  })));
  const secondaryKey = getConfigValue(env, "OPENAI_AUDIO_API_KEY");
  if (secondaryKey) candidates.push(fromForm("openai", "https://api.openai.com/v1/audio/transcriptions", secondaryKey,
    modelSetting(env, "OPENAI_AUDIO_MODEL", "whisper-1"), 0));
  return chain(env, "kortexa-audio", candidates);
}

function imageData(data: unknown, mime: string) {
  if (typeof data !== "string" || data.length > 16 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4) return "";
  if (!/^image\/(?:png|jpeg|webp)$/.test(mime)) return "";
  return `data:${mime};base64,${data}`;
}

export function routeImage(env: MediaEnvironment, prompt: string, steps: number) {
  const candidates: Attempt[] = [];
  const ai = env.AI as { run?: (model: string, input: { prompt: string; steps: number }) => Promise<{ image?: string }> } | undefined;
  if (typeof ai?.run === "function") candidates.push({
    provider: "cloudflare-workers-ai", model: PROVIDER_ENDPOINTS.cloudflareFlux, async run() {
      const result = await ai.run!(PROVIDER_ENDPOINTS.cloudflareFlux, { prompt, steps });
      return { output: imageData(result?.image, "image/jpeg") };
    },
  });
  const model = modelSetting(env, "OPENROUTER_IMAGE_MODEL", "bytedance-seed/seedream-4.5");
  const fallback = pool(env, "openrouter").slice(0, 1).map((key, slot) => ({
    provider: "openrouter", model, slot, async run() {
      const result = await post<{ data?: { b64_json?: string; media_type?: string }[]; usage?: { total_tokens?: number } }>(
        `${PROVIDER_ENDPOINTS.openrouter}/images`, key, { model, prompt, response_format: "b64_json" }, false, 90000);
      const image = result.data?.[0];
      return { output: imageData(image?.b64_json, image?.media_type ?? "image/png"), tokens: usage(result.usage?.total_tokens) };
    },
  }));
  if (getConfigValue(env, "OPENROUTER_IMAGE_MODEL")) candidates.unshift(...fallback);
  else candidates.push(...fallback);
  return chain(env, "kortexa-image", candidates);
}
