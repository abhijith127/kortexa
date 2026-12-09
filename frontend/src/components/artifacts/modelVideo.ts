import { apiFetch, readApiError, readApiJson } from "../../auth/supabase";

function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      window.clearTimeout(timeout);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

export async function generateModelVideo(prompt: string, signal: AbortSignal, progress: (message: string) => void) {
  progress("Submitting the video to OpenRouter");
  const submission = await apiFetch("/api/videos/generate", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt }), signal,
  });
  if (!submission.ok) throw new Error(await readApiError(submission, "Video generation failed"));
  const { job, model, provider } = await readApiJson<{ job?: string; model?: string; provider?: string }>(submission);
  if (!job) throw new Error("The video provider did not return a job.");
  progress(model ? `Queued with ${model}` : "Queued with the video model");

  const query = new URLSearchParams({ job });
  const deadline = Date.now() + 15 * 60 * 1000;
  let failures = 0;
  let rendering = false;
  while (Date.now() < deadline) {
    await delay(5000, signal);
    const response = await apiFetch(`/api/videos/status?${query}`, { signal }).catch(error => {
      signal.throwIfAborted();
      if (!(error instanceof TypeError)) throw error;
      return undefined;
    });
    if (!response || [429, 500, 502, 503, 504].includes(response.status)) {
      if (++failures <= 5) continue;
      throw new Error(response
        ? await readApiError(response, "Could not check the existing video job")
        : "Lost connection while checking the existing video job.");
    }
    failures = 0;
    if (!response.ok) throw new Error(await readApiError(response, "Could not check the video job"));
    const { status } = await readApiJson<{ status?: string }>(response);
    if (status === "completed") {
      progress("Downloading the finished video");
      const file = await apiFetch(`/api/videos/content?${query}`, { signal });
      if (!file.ok) throw new Error(await readApiError(file, "Could not download the video"));
      const media = await file.blob();
      if (!media.size || !/^video\/(?:mp4|webm)$/.test(media.type)) throw new Error("The provider returned no playable video.");
      return { media, model, provider };
    }
    if (status === "failed") throw new Error("The video model could not finish this prompt. Try changing the scene description.");
    if (status === "cancelled" || status === "expired") throw new Error(`The provider marked this video job as ${status}.`);
    if (status === "processing" && !rendering) {
      rendering = true;
      progress("Rendering the video");
    }
  }
  throw new Error("The video is taking longer than expected. Check OpenRouter activity for the existing job.");
}
