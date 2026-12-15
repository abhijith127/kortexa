import { apiFetch, readApiError, readApiJson } from "../../auth/supabase";
import { listSyncedCreations, pushSync } from "../../lib/accountSync";

export const creationKinds = { image: "Image", deck: "Deck", doc: "Document", video: "Video" } as const;
export type CreationKind = keyof typeof creationKinds;
export type VideoMode = "ai" | "explainer";
export const imageDataUrlPattern = /^data:image\/(?:jpeg|png|webp);base64,/;
export type Slide = { title: string; bullets: string[] };
export type Creation = {
  id: string; family: string; account: string; session: string; time: number; kind: CreationKind; title: string;
  prompt: string; slides?: Slide[]; markdown?: string; media?: Blob; model?: string; provider?: string; videoMode?: VideoMode;
};

export function creationIntent(prompt: string): { kind: CreationKind; brief: string } | undefined {
  const tagged = /^\s*\/(image|deck|doc|video)\s+(.+)$/is.exec(prompt);
  if (tagged) return { kind: tagged[1].toLowerCase() as CreationKind, brief: tagged[2].trim() };
  if (!/^(?:(?:please|could you|can you)\s+)*(?:make|create|generate|design|draw|write|build|produce|draft)\b/i.test(prompt.trim())) return;
  const match = /\b(image|illustration|picture|video|animation|deck|presentation|slides|report|document|readme)\b/i.exec(prompt);
  if (!match) return;
  const term = match[1].toLowerCase();
  return { kind: /^(image|illustration|picture)$/.test(term) ? "image" : /^(video|animation)$/.test(term) ? "video" : /^(deck|presentation|slides)$/.test(term) ? "deck" : "doc", brief: prompt.trim() };
}

function storage<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("kortexa-creations", 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore("creations", { keyPath: "id" });
      store.createIndex("account", "account");
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("creations", mode);
      const result = act(tx.objectStore("creations"));
      tx.oncomplete = () => { db.close(); resolve(result.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

/** Synced copy of a creation: media travels as a data URL when it is small enough. */
type SyncedCreation = Omit<Creation, "media"> & { mediaDataUrl?: string };
const MAX_SYNC_MEDIA = 600_000;
const syncKey = (id: string) => `creation:${id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)}`;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function pushCreation(creation: Creation) {
  const { media, ...rest } = creation;
  const payload: SyncedCreation = { ...rest };
  // Images up to ~600 KB sync; videos and larger files stay on this device.
  if (media && media.size <= MAX_SYNC_MEDIA && media.type.startsWith("image/")) payload.mediaDataUrl = await blobToDataUrl(media);
  if (media && !payload.mediaDataUrl) return; // nothing useful to sync without the media
  await pushSync(syncKey(creation.id), payload);
}

export async function listCreations(account: string) {
  const local = await storage<Creation[]>("readonly", store => store.index("account").getAll(account));
  // Bring in creations saved from the user's other devices.
  const known = new Set(local.map(item => item.id));
  const remote = (await listSyncedCreations<SyncedCreation>()).map(item => item.payload)
    .filter(item => item && typeof item.id === "string" && item.account === account && !known.has(item.id));
  for (const item of remote) {
    const { mediaDataUrl, ...rest } = item;
    let media: Blob | undefined;
    if (mediaDataUrl && imageDataUrlPattern.test(mediaDataUrl)) {
      try { media = await (await fetch(mediaDataUrl)).blob(); } catch { continue; }
    }
    const creation: Creation = { ...rest, media };
    await storage("readwrite", store => store.put(creation)).catch(() => undefined);
    local.push(creation);
  }
  return local;
}
export async function saveCreation(creation: Creation) {
  const result = await storage("readwrite", store => store.put(creation));
  void pushCreation(creation).catch(() => undefined);
  return result;
}

function parseSlides(output: string): Slide[] {
  const block = output.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  let input: unknown;
  try { input = JSON.parse(block); } catch { throw new Error("The model returned an unreadable outline. Try generating it again."); }
  if (!Array.isArray(input)) throw new Error("The model returned an unreadable outline.");
  const slides = input.slice(0, 12).flatMap(item => {
    if (!item || typeof item.title !== "string" || !Array.isArray(item.bullets)) return [];
    const bullets = item.bullets.filter((value: unknown): value is string => typeof value === "string" && Boolean(value.trim()))
      .slice(0, 6).map((value: string) => value.trim().slice(0, 280));
    return bullets.length && item.title.trim() ? [{ title: item.title.trim().slice(0, 120), bullets }] : [];
  });
  if (!slides.length) throw new Error("The model returned no usable sections.");
  return slides;
}

export async function createContent(kind: CreationKind, prompt: string, mode: "student" | "family", signal: AbortSignal,
  progress: (message: string) => void, frame: (image: string) => void, videoMode: VideoMode = "ai"): Promise<Pick<Creation, "media" | "markdown" | "slides" | "model" | "provider" | "videoMode">> {
  if (kind === "image") {
    progress("Waiting for the image provider");
    const response = await apiFetch("/api/images/generate", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, steps: 6 }), signal,
    });
    if (!response.ok) throw new Error(await readApiError(response, "Image generation is unavailable."));
    const value = await readApiJson<{ imageDataUrl?: string; model?: string; provider?: string }>(response);
    if (!value.imageDataUrl || !imageDataUrlPattern.test(value.imageDataUrl)) throw new Error("The provider returned no usable image.");
    const media = await (await fetch(value.imageDataUrl, { signal })).blob();
    frame(value.imageDataUrl);
    progress("Preparing image preview");
    return { media, model: value.model, provider: value.provider };
  }
  if (kind === "video" && videoMode === "ai") {
    const { generateModelVideo } = await import("./modelVideo");
    return { ...await generateModelVideo(prompt, signal, progress), videoMode };
  }

  progress(kind === "doc" ? "Drafting the document" : "Drafting the outline");
  const instruction = kind === "doc"
    ? "Return only the finished document in clean Markdown. Use headings, lists and tables where useful. Do not use pipe-block routing markers."
    : `Return only a JSON array of 4 to 8 ${kind === "video" ? "video scenes" : "slides"}, each with "title" (string) and "bullets" (an array of 1–4 short strings). Write the finished viewer-facing content. Do not use pipe-block routing markers.`;
  const response = await apiFetch("/api/process", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({ mode, prompt: `${instruction}\n\nUser brief:\n${prompt}`, responseDepth: "balanced" }),
  });
  if (!response.ok) throw new Error(await readApiError(response, "Generation is unavailable."));
  const { result } = await readApiJson<{ result?: string }>(response);
  if (!result?.trim()) throw new Error("The model returned no usable content.");
  if (kind === "doc") {
    progress("Formatting the document");
    const markdown = result.trim().replace(/^```(?:markdown|md)\s*([\s\S]*)\s*```$/i, "$1").trim();
    if (/^(?:```json|\{\s*"|\[\s*\{)/i.test(markdown)) throw new Error("The model returned structured data instead of a formatted document.");
    return { markdown };
  }
  const slides = parseSlides(result);
  if (kind === "deck") {
    progress(`Prepared ${slides.length} editable slides`);
    return { slides };
  }
  const { renderCreationVideo } = await import("./creationVideo");
  return { media: await renderCreationVideo(slides, signal, progress, frame), videoMode, provider: "Browser explainer" };
}
