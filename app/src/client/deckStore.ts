import type { DeckContent, DeckDetail, DeckSummary } from "@cp/shared";

/**
 * Device-side deck cache (E4-7). Decks open instantly from IndexedDB and still open offline;
 * the server copy in D1 stays the source of truth and replaces the cache whenever it loads.
 * Unsaved edits are kept as drafts so a closed tab or a dropped connection doesn't lose them.
 */

const DB_NAME = "commander-platform-decks";
const STORES = ["list", "decks", "drafts"] as const;
type Store = (typeof STORES)[number];

export interface DeckDraft {
  name: string;
  content: DeckContent;
  /** Deck version the edits started from. */
  baseVersion: number;
  note: string;
  savedAt: string;
  /** True when a save was attempted and failed (e.g. offline): retry when back online. */
  pendingSync: boolean;
}

let dbPromise: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function get<T>(store: Store, key: string): Promise<T | undefined> {
  try {
    const d = await db();
    return await new Promise((resolve, reject) => {
      const r = d.transaction(store).objectStore(store).get(key);
      r.onsuccess = () => resolve(r.result as T | undefined);
      r.onerror = () => reject(r.error);
    });
  } catch {
    return undefined; // private browsing or storage disabled: behave as an empty cache
  }
}

async function put(store: Store, key: string, value: unknown): Promise<void> {
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction(store, "readwrite");
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore: the cache is an optimisation
  }
}

async function del(store: Store, key: string): Promise<void> {
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction(store, "readwrite");
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

/** Cache is per signed-in user so a shared device doesn't mix players' decks. */
const listKey = (userId: string) => `list:${userId}`;

export const deckStore = {
  getList: (userId: string) => get<DeckSummary[]>("list", listKey(userId)),
  putList: (userId: string, decks: DeckSummary[]) => put("list", listKey(userId), decks),
  getDeck: (id: string) => get<DeckDetail>("decks", id),
  putDeck: (deck: DeckDetail) => put("decks", deck.id, deck),
  removeDeck: async (userId: string, id: string) => {
    await del("decks", id);
    await del("drafts", id);
    const list = await get<DeckSummary[]>("list", listKey(userId));
    if (list) await put("list", listKey(userId), list.filter((d) => d.id !== id));
  },
  getDraft: (id: string) => get<DeckDraft>("drafts", id),
  putDraft: (id: string, draft: DeckDraft) => put("drafts", id, draft),
  clearDraft: (id: string) => del("drafts", id),
};
