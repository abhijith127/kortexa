import { Hono, type Context } from "hono";
import { getAuthenticatedUserId } from "../auth/session";
import { getConfigValue, getToken, PROVIDER_ENDPOINTS, PROVIDER_TOKEN_NAMES, type TokenEnvironment } from "../config/tokens";
import { getGates } from "../gates";

const endpoint = `${PROVIDER_ENDPOINTS.openrouter}/videos`;
const origins = new Set(["https://openrouter.ai", "https://eu.openrouter.ai", "https://us.openrouter.ai"]);
const pending = new Set(["pending", "queued", "in_progress", "processing", "running"]);
const terminal = new Set(["completed", "failed", "cancelled", "expired"]);
type UpstreamJob = { id?: string; polling_url?: string; status?: string; unsigned_urls?: string[] };
type VideoJob = { userId: number; id: string; poll: string; expires: number };
const encoder = new TextEncoder();

function videoUrl(value: unknown, id: string, content = false) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,160}$/.test(id)) return;
  const url = URL.parse(value, endpoint);
  const path = `/api/v1/videos/${id}${content ? "/content" : ""}`;
  if (url && origins.has(url.origin) && !url.username && !url.password && url.pathname === path) return url;
}

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decode(value: string) {
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

function signingKey(key: string) {
  return crypto.subtle.importKey("raw", encoder.encode(`kortexa:video-job:v1:${key}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function signJob(job: VideoJob, key: string) {
  const payload = encode(encoder.encode(JSON.stringify(job)));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(key), encoder.encode(payload));
  return `${payload}.${encode(new Uint8Array(signature))}`;
}

async function readJob(token: string, userId: number, key: string) {
  if (!/^[\w-]{1,1400}\.[\w-]{43}$/.test(token)) return;
  const [payload, signature] = token.split(".");
  try {
    if (!await crypto.subtle.verify("HMAC", await signingKey(key), decode(signature), encoder.encode(payload))) return;
    const job = JSON.parse(new TextDecoder().decode(decode(payload))) as VideoJob;
    if (job.userId === userId && job.expires > Date.now() && videoUrl(job.poll, job.id)) return job;
  } catch {
    return;
  }
}

function upstream(url: string | URL, key: string, body?: object) {
  return fetch(url, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(body ? 20000 : 45000),
  });
}

function providerError(c: Context, status: number) {
  if (status === 400 || status === 422) return c.json({ error: "The video model rejected this request. Review the prompt and try again." }, 422);
  if (status === 401 || status === 403 || status === 402) return c.json({ error: "OpenRouter video needs a valid API key, model access, and available credits." }, 502);
  if (status === 429) return c.json({ error: "The video provider is rate-limited. Wait a moment and try again." }, 429);
  if (status === 404 || status === 410) return c.json({ error: "The video model or its output is unavailable. Check the configured model and try again." }, 410);
  return c.json({ error: "The video provider is temporarily unavailable." }, 503);
}

const videoKey = (c: Context) => getToken(c.env, PROVIDER_TOKEN_NAMES.openrouter);
export const videosRouter = new Hono<{ Bindings: TokenEnvironment }>();

videosRouter.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

videosRouter.post("/generate", async c => {
  const body = await c.req.json<{ prompt?: unknown }>().catch(() => null);
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 6000) return c.json({ error: "Video prompts must be between 1 and 6000 characters." }, 400);
  const key = videoKey(c);
  if (!key) return c.json({ error: "Connect an OpenRouter API key on the Edge API to generate AI video." }, 503);
  const rateLimit = getGates(c)?.rateLimit;
  if (!rateLimit) return c.json({ error: "Video generation quota is unavailable." }, 503);
  const userId = getAuthenticatedUserId(c);
  const quota = await rateLimit.checkRateLimit(userId, { rpm: 3 });
  if (!quota.allowed || !await rateLimit.markNovelLLMRequest(userId, 15000)) {
    return c.json({ error: "Wait at least 15 seconds between video requests and check your quota." }, 429);
  }

  const model = getConfigValue(c.env, "OPENROUTER_VIDEO_MODEL") ?? "google/veo-3.1";
  try {
    const response = await upstream(endpoint, key, { model, prompt });
    if (!response.ok) return providerError(c, response.status);
    const value = await response.json() as UpstreamJob;
    const poll = value.id && videoUrl(value.polling_url, value.id);
    if (!value.id || !poll) throw new Error("Provider did not return a valid job");
    const job = await signJob({ id: value.id, poll: poll.href, userId, expires: Date.now() + 3600000 }, key);
    return c.json({ job, model, provider: "openrouter" }, 202);
  } catch {
    return c.json({ error: "Could not confirm video submission. Check OpenRouter activity before resubmitting." }, 502);
  }
});

videosRouter.get("/:action", async c => {
  const action = c.req.param("action");
  if (action !== "status" && action !== "content") return c.notFound();
  const key = videoKey(c);
  if (!key) return c.json({ error: "The OpenRouter video connection is unavailable." }, 503);
  const handle = c.req.query("job") ?? "";
  const job = await readJob(handle, getAuthenticatedUserId(c), key);
  if (!job) return c.json({ error: "This video job is unavailable or has expired." }, 404);

  try {
    const response = await upstream(job.poll, key);
    if (!response.ok) return providerError(c, response.status);
    const value = await response.json() as UpstreamJob;
    if (value.id !== job.id || !value.status || !(pending.has(value.status) || terminal.has(value.status))) throw new Error("Invalid job status");
    if (action === "status") return c.json({ status: value.status === "pending" || value.status === "queued" ? "queued" : pending.has(value.status) ? "processing" : value.status });
    if (value.status !== "completed") return c.json({ error: "The video is not ready to download." }, 409);
    const url = videoUrl(value.unsigned_urls?.[0], job.id, true);
    if (!url) throw new Error("Invalid video output");
    const media = await upstream(url, key);
    if (!media.ok) return providerError(c, media.status);
    const mime = media.headers.get("content-type")?.split(";")[0].toLowerCase();
    if (!media.body || (mime !== "video/mp4" && mime !== "video/webm" && mime !== "application/octet-stream")) {
      throw new Error("Provider did not return a video");
    }
    return new Response(media.body, { headers: { "Content-Type": mime === "video/webm" ? mime : "video/mp4", "Cache-Control": "no-store" } });
  } catch {
    return c.json({ error: "Could not retrieve the video from OpenRouter. Try again shortly." }, 503);
  }
});
