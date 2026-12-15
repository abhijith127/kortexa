import { afterEach, describe, expect, it, vi } from "vitest";
import { byokTestRouter, explain, testRequest } from "./byokTest";

afterEach(() => vi.unstubAllGlobals());

describe("byok test", () => {
  it("builds provider-specific requests without putting the key in the URL", () => {
    expect(testRequest({ type: "google", baseUrl: "https://g", apiKey: "K" })).toEqual({ url: "https://g/models?pageSize=1", headers: { "x-goog-api-key": "K" } });
    expect(testRequest({ type: "anthropic", baseUrl: "https://a", apiKey: "K" }).headers["x-api-key"]).toBe("K");
    expect(testRequest({ type: "groq", baseUrl: "https://o", apiKey: "K" }).headers.Authorization).toBe("Bearer K");
  });
  it("explains common failures plainly", () => {
    expect(explain(401)).toMatch(/rejected/);
    expect(explain(429)).toMatch(/quota/);
  });
  it("reports ok, rejected and missing keys", async () => {
    const send = (headers: Record<string, string>) => byokTestRouter.request("/", { method: "POST", headers });
    expect((await send({})).status).toBe(400);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    expect(await (await send({ "X-BYOK-Provider": "groq", "X-BYOK-Key": "abc" })).json()).toMatchObject({ ok: true });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    expect(await (await send({ "X-BYOK-Provider": "groq", "X-BYOK-Key": "abc" })).json()).toMatchObject({ ok: false });
  });
});
