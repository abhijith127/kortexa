export function isLocalTextTask(prompt: string): boolean {
  return /^(?:act as a careful study-note summarizer\.|translate the source text faithfully\.|summari[sz]e\s*:|translate\s+(?:into|to)\s+[^:\n]+:)/i.test(prompt.trim());
}

export function runLocalTextTask(prompt: string, signal: AbortSignal): Promise<{ output: string; model: string }> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./workers/localAi.worker.ts", import.meta.url), { type: "module" });
    const cleanup = () => {
      worker.terminate();
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanup();
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      cleanup();
      if (data.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = () => {
      cleanup();
      reject(new Error("The on-device model could not start."));
    };
    worker.postMessage(prompt);
  });
}
