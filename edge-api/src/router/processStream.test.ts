import { afterEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { initializeGates } from "../gates";
import { RateLimitGate } from "../gates/rateLimit";
import { kortexaRouter } from "./kortexaRouter";

const db = { query: async () => ({ rows: [] }) };

function app() {
  const server = new Hono();
  server.use("*", async (c, next) => { c.set("userId", 1); await initializeGates(db, c); await next(); });
  server.route("/", kortexaRouter);
  return server;
}

const ask = (accept: string) => app().request("/process", {
  method: "POST", headers: { "Content-Type": "application/json", Accept: accept },
  body: JSON.stringify({ prompt: "explain why the sky looks blue", mode: "student" }),
}, { GROQ_API_KEY: "test-key", DB: db });

function stubProvider() {
  const spent = vi.fn(async () => true);
  vi.spyOn(RateLimitGate.prototype, "getStatus").mockResolvedValue({ available: true, tpd_remaining: 10_000 } as never);
  vi.spyOn(RateLimitGate.prototype, "checkRateLimit").mockResolvedValue({ allowed: true, headers: {} } as never);
  vi.spyOn(RateLimitGate.prototype, "markNovelLLMRequest").mockResolvedValue(true);
  vi.spyOn(RateLimitGate.prototype, "recordReportedUsage").mockImplementation(spent);
  const upstream = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const streaming = JSON.parse(String(init?.body)).stream === true;
    const usage = { prompt_tokens: 4, completion_tokens: 3, total_tokens: 7 };
    return streaming
      ? new Response(`data: {"choices":[{"delta":{"content":"AIM|Light "}}]}\n\ndata: {"choices":[{"delta":{"content":"scatters."},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":${JSON.stringify(usage)}}\n\ndata: [DONE]\n\n`)
      : Response.json({ choices: [{ message: { content: "AIM|Light scatters." } }], usage });
  });
  vi.stubGlobal("fetch", upstream);
  return { spent, upstream };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("POST /process", () => {
  it("streams the text, then sends the usual body and records usage once", async () => {
    const { spent } = stubProvider();
    const response = await ask("text/event-stream");
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const events = await response.text();
    expect(events).toContain('event: delta\ndata: "AIM|Light "');
    expect(events).toContain('event: delta\ndata: "scatters."');
    const done = JSON.parse(events.split("event: done\ndata: ")[1].split("\n")[0]);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ result: "AIM|Light scatters.", provider: "groq", tokensUsed: 7 });
    expect(spent).toHaveBeenCalledTimes(1);
  });

  it("still answers plain JSON requests without streaming upstream", async () => {
    const { upstream } = stubProvider();
    const response = await ask("application/json");
    expect(await response.json()).toMatchObject({ result: "AIM|Light scatters.", tokensUsed: 7 });
    expect(JSON.parse(String(upstream.mock.calls[0][1]?.body)).stream).toBeUndefined();
  });

  it("reports request errors inside the stream with their status", async () => {
    const response = await app().request("/process", {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "text/event-stream" }, body: JSON.stringify({ prompt: "" }),
    }, { DB: db });
    expect(await response.text()).toContain('"status":400');
  });
});
