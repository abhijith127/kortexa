/**
 * Account sync client. Chats, settings and creations are saved to the user's
 * Kortexa account so they follow them to every device.
 *
 * Conversations merge by id: the copy with more turns wins, and ids in the
 * tombstone list stay deleted everywhere.
 */
import { apiFetch } from "../auth/supabase";
import { applyTheme } from "../components/ui/Glass";

export { mergeConversations, type SyncedConversation, type ConversationDoc } from "./syncMerge";
const MAX_TOMBSTONES = 200;

export async function pullSync<T>(key: string): Promise<{ payload: T | null; updatedAt: number } | null> {
  try {
    const response = await apiFetch(`/api/sync/${encodeURIComponent(key)}`);
    if (!response.ok) return null;
    return await response.json() as { payload: T | null; updatedAt: number };
  } catch { return null; }
}

export async function pushSync(key: string, payload: unknown): Promise<boolean> {
  try {
    const response = await apiFetch(`/api/sync/${encodeURIComponent(key)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payload }),
    });
    return response.ok;
  } catch { return false; }
}

export async function listSyncedCreations<T>(): Promise<{ key: string; payload: T }[]> {
  try {
    const response = await apiFetch("/api/sync?prefix=creation:");
    if (!response.ok) return [];
    return ((await response.json()) as { items: { key: string; payload: T }[] }).items;
  } catch { return []; }
}

/** Tombstones for chats deleted on this device, so other devices drop them too. */
export function readTombstones(userId: string): string[] {
  try { return JSON.parse(localStorage.getItem(`kortexa-deleted-${userId}`) || "[]"); } catch { return []; }
}
export function addTombstone(userId: string, id: string) {
  const next = [...readTombstones(userId).filter(value => value !== id), id].slice(-MAX_TOMBSTONES);
  try { localStorage.setItem(`kortexa-deleted-${userId}`, JSON.stringify(next)); } catch { /* storage full */ }
}
export function removeTombstone(userId: string, id: string) {
  try { localStorage.setItem(`kortexa-deleted-${userId}`, JSON.stringify(readTombstones(userId).filter(value => value !== id))); } catch { /* optional */ }
}

/** Settings that follow the account. Values are raw localStorage strings. */
export const syncedSettingKeys = ["kortexa-preferences", "kortexa-theme", "kortexa-mascot-look"] as const;

export function readSettings(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of syncedSettingKeys) {
    const value = localStorage.getItem(key);
    if (value !== null) out[key] = value;
  }
  return out;
}

export function applySettings(settings: Record<string, string> | null | undefined): boolean {
  if (!settings) return false;
  let changed = false;
  for (const key of syncedSettingKeys) {
    const value = settings[key];
    if (typeof value === "string" && localStorage.getItem(key) !== value) {
      localStorage.setItem(key, value);
      changed = true;
    }
  }
  if (changed) {
    applyTheme();
    window.dispatchEvent(new Event("kortexa-mascot-look"));
    try {
      const preferences = JSON.parse(localStorage.getItem("kortexa-preferences") || "null");
      if (preferences) window.dispatchEvent(new CustomEvent("kortexa-preferences-changed", { detail: preferences }));
    } catch { /* malformed preferences stay local */ }
  }
  return changed;
}
