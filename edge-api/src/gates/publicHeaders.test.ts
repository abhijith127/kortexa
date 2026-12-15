import { describe, expect, it } from "vitest";
import { publicRateHeaders } from "./freeLLMRouter";

describe("publicRateHeaders", () => {
  it("keeps only rate-limit headers", () => {
    expect(publicRateHeaders({
      "set-cookie": "__cf_bm=secret", "x-request-id": "req_1", server: "cloudflare",
      "x-ratelimit-remaining-tokens": "7626", "x-ratelimit-reset-requests": "14m",
    })).toEqual({ "x-ratelimit-remaining-tokens": "7626", "x-ratelimit-reset-requests": "14m" });
  });
  it("returns undefined when nothing is safe", () => {
    expect(publicRateHeaders({ "set-cookie": "x" })).toBeUndefined();
    expect(publicRateHeaders(undefined)).toBeUndefined();
  });
});
