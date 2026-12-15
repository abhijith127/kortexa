import { describe, expect, it } from "vitest";
import { readProcessStream } from "./processStream";

function sse(...chunks: string[]) {
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    start(controller) { chunks.forEach(chunk => controller.enqueue(encoder.encode(chunk))); controller.close(); },
  }), { headers: { "Content-Type": "text/event-stream" } });
}

describe("readProcessStream", () => {
  it("collects text across chunk boundaries, honours reset and returns the final body", async () => {
    const seen: string[] = [];
    const response = await readProcessStream(sse(
      'event: delta\ndata: "bad "\n\n', "event: reset\ndata: null\n\n", 'event: delta\nda', 'ta: "Hel"\n\nevent: delta\ndata: "lo\\n"\n\n',
      'event: done\ndata: {"status":200,"body":{"result":"Hello"}}\n\n',
    ), text => seen.push(text));
    expect(seen).toEqual(["bad ", "", "Hel", "Hello\n"]);
    expect(await response.json()).toEqual({ result: "Hello" });
  });

  it("keeps the server's error status", async () => {
    const response = await readProcessStream(sse('event: done\ndata: {"status":429,"body":{"error":"Daily token budget reached"}}\n\n'), () => undefined);
    expect(response.status).toBe(429);
  });

  it("passes a plain JSON response through untouched", async () => {
    const plain = new Response("{}", { headers: { "Content-Type": "application/json" } });
    expect(await readProcessStream(plain, () => undefined)).toBe(plain);
  });

  it("fails when the stream ends early", async () => {
    await expect(readProcessStream(sse('event: delta\ndata: "half"\n\n'), () => undefined)).rejects.toThrow("interrupted");
  });
});
