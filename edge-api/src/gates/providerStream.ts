/**
 * Reads a provider's server-sent answer, handing each new piece of text to
 * `onText`. A stream that errors or ends without a finish marker throws, so a
 * cut-off answer is never returned (or cached) as a complete one.
 */
type Usage = { prompt_tokens: number; completion_tokens: number; total_tokens: number };

/** Providers known to report token usage on streamed answers, so the quota stays accurate. */
const STREAMABLE = new Set(["groq", "google", "openrouter", "cerebras", "mistral", "nvidia"]);
export const canStream = (providerId: string) => STREAMABLE.has(providerId.replace(/-\d+$/, ""));

async function readEvents(response: Response, onData: (data: any) => void): Promise<void> {
  if (!response.body) throw new Error("Provider returned an empty stream");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      pending += done ? "\n" : decoder.decode(value, { stream: true });
      let newline: number;
      while ((newline = pending.indexOf("\n")) >= 0) {
        const line = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        const data = JSON.parse(payload);
        if (data.error) throw new Error(`Provider stream failed: ${String(data.error.message ?? "unknown error").slice(0, 200)}`);
        onData(data);
      }
      if (done) return;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

/** OpenAI-compatible `chat/completions` with `stream: true`. */
export async function readChatStream(response: Response, onText: (text: string) => void): Promise<{ output: string; usage?: Usage }> {
  let output = "";
  let usage: Usage | undefined;
  let finished = false;
  await readEvents(response, data => {
    const choice = data.choices?.[0];
    const text = choice?.delta?.content;
    if (typeof text === "string" && text) { output += text; onText(text); }
    if (choice?.finish_reason) finished = true;
    usage = data.usage ?? data.x_groq?.usage ?? usage;
  });
  if (!finished) throw new Error("Provider stream ended early");
  return { output, usage };
}

/** Gemini `streamGenerateContent?alt=sse`. */
export async function readGeminiStream(response: Response, onText: (text: string) => void): Promise<{ output: string; usage?: Usage }> {
  let output = "";
  let usage: Usage | undefined;
  let finished = false;
  await readEvents(response, data => {
    const candidate = data.candidates?.[0];
    for (const part of candidate?.content?.parts ?? []) {
      if (typeof part.text === "string" && part.text && !part.thought) { output += part.text; onText(part.text); }
    }
    if (candidate?.finishReason) finished = true;
    const meta = data.usageMetadata;
    if (Number.isSafeInteger(meta?.totalTokenCount)) {
      usage = { prompt_tokens: meta.promptTokenCount, completion_tokens: meta.candidatesTokenCount, total_tokens: meta.totalTokenCount };
    }
  });
  if (!finished) throw new Error("Provider stream ended early");
  return { output, usage };
}
