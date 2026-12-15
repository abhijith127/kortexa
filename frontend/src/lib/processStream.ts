/**
 * Reads the edge API's streamed answer. Text arrives as `delta` events and the
 * last `done` event carries the same status and JSON body as a normal request,
 * so it is handed back as a Response and callers handle errors as before.
 */
export async function readProcessStream(response: Response, onText: (text: string) => void): Promise<Response> {
  if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) return response;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += value.replace(/\r/g, "");
      let boundary: number;
      while ((boundary = pending.indexOf("\n\n")) >= 0) {
        const lines = pending.slice(0, boundary).split("\n");
        pending = pending.slice(boundary + 2);
        const event = lines.find(line => line.startsWith("event:"))?.slice(6).trim();
        const data = lines.filter(line => line.startsWith("data:")).map(line => line.slice(5).replace(/^ /, "")).join("\n");
        if (event === "delta") onText(text += JSON.parse(data) as string);
        else if (event === "reset") onText(text = "");
        else if (event === "done") {
          const result = JSON.parse(data) as { status: number; body: unknown };
          return new Response(JSON.stringify(result.body), { status: result.status, headers: { "Content-Type": "application/json" } });
        }
      }
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  throw new Error("The answer was interrupted before it finished. Please try again.");
}
