/** Pure merge rules for account sync (no browser or network access). */
export type SyncedConversation = { id: string; turns: unknown[] };
export type ConversationDoc<T extends SyncedConversation> = { items: T[]; deleted: string[] };

const MAX_TOMBSTONES = 200;

export function mergeConversations<T extends SyncedConversation>(local: ConversationDoc<T>, remote: ConversationDoc<T> | null, limit: number): ConversationDoc<T> {
  const deleted = [...new Set([...(remote?.deleted ?? []), ...local.deleted])].slice(-MAX_TOMBSTONES);
  const gone = new Set(deleted);
  const byId = new Map<string, T>();
  // Local order first (most recent at the top), then anything only the server has.
  for (const item of [...local.items, ...(remote?.items ?? [])]) {
    if (gone.has(item.id)) continue;
    const seen = byId.get(item.id);
    if (!seen || item.turns.length > seen.turns.length) byId.set(item.id, item);
  }
  return { items: [...byId.values()].slice(0, limit), deleted };
}

