import { Hono } from "hono";
import type { Context } from "hono";
import { getAuthenticatedUserId } from "../auth/session";
import { getGates } from "../gates";
import { MediaRoutingError, routeImage } from "./mediaFailover";

export const imagesRouter = new Hono();

imagesRouter.post("/generate", async (c: Context) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return c.json({ error: "Request body must be valid JSON." }, 400);
    }
    throw error;
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return c.json({ error: "An image prompt is required." }, 400);
  }

  const prompt = "prompt" in body && typeof body.prompt === "string"
    ? body.prompt.trim()
    : "";
  const steps = "steps" in body ? body.steps : 4;
  if (!prompt || prompt.length > 2048) {
    return c.json({ error: "Image prompts must be between 1 and 2048 characters." }, 400);
  }
  if (typeof steps !== "number" || !Number.isInteger(steps) || steps < 1 || steps > 8) {
    return c.json({ error: "Image generation steps must be an integer from 1 to 8." }, 400);
  }

  const gates = getGates(c);
  if (!gates?.rateLimit) {
    return c.json({ error: "Image generation rate limit is unavailable." }, 500);
  }
  const rateCheck = await gates.rateLimit.checkRateLimit(getAuthenticatedUserId(c), { rpm: 5 });
  if (!rateCheck.allowed) {
    for (const [name, value] of Object.entries(rateCheck.headers)) c.header(name, value);
    return c.json({ error: "Image generation rate limit reached. Please try again shortly." }, 429);
  }

  try {
    const result = await routeImage(c.env, prompt, steps);
    return c.json({ imageDataUrl: result.output, alias: "kortexa-image", provider: result.provider, model: result.model, attempts: result.attempts });
  } catch (error) {
    if (error instanceof MediaRoutingError) {
      if ([401, 402, 403].includes(error.lastStatus ?? 0)) return c.json({ error: "The image provider needs a valid API key, model access, and available credits." }, 502);
      if (error.lastStatus === 429) return c.json({ error: "The image provider is at capacity. Wait a moment and retry." }, 429);
      if (error.lastStatus === 404) return c.json({ error: "The configured image model is unavailable." }, 502);
    }
    return c.json({ error: "The image models are temporarily unavailable. Wait a moment and retry." }, 503);
  }
});
