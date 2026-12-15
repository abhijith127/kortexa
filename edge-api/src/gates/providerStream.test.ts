import { describe, expect, it } from "vitest";
import { canStream, readChatStream, readGeminiStream } from "./providerStream";

function body(...chunks: string[]) {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) { chunks.forEach(chunk => controller.enqueue(encoder.encode(chunk))); controller.close(); },
  }));
}

describe("provider streams", () => {
  it("joins OpenAI-style deltas and keeps reported usage", async () => {
    const seen: string[] = [];
    const result = await readChatStream(body(
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\r\n\r\ndata: {"choi',
      'ces":[{"delta":{"content":"lo"},"finish_reason":"stop"}]}\n\n',
      'data: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":2,"total_tokens":5}}\n\ndata: [DONE]\n\n',
    ), text => seen.push(text));
    expect(seen).toEqual(["Hel", "lo"]);
    expect(result).toEqual({ output: "Hello", usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } });
  });

  it("reads Gemini parts, skips thoughts and maps usage", async () => {
    const result = await readGeminiStream(body(
      'data: {"candidates":[{"content":{"parts":[{"text":"hmm","thought":true},{"text":"Hi"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":1,"candidatesTokenCount":1,"totalTokenCount":2}}\n\n',
    ), () => undefined);
    expect(result).toEqual({ output: "Hi", usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
  });

  it("rejects cut-off and failed streams", async () => {
    await expect(readChatStream(body('data: {"choices":[{"delta":{"content":"half"}}]}\n\n'), () => undefined)).rejects.toThrow("ended early");
    await expect(readChatStream(body('data: {"error":{"message":"overloaded"}}\n\n'), () => undefined)).rejects.toThrow("overloaded");
  });

  it("only streams providers that report usage", () => {
    expect(["groq", "groq-2", "google"].every(canStream)).toBe(true);
    expect(["requesty", "freellm-proxy", "anthropic", "cloudflare"].some(canStream)).toBe(false);
  });
});
