import { useEffect, useState } from "react";
import { CardSearchIndex, type CardSyncStatus, type SearchEntry } from "@cp/shared";
import { api } from "./api";

/**
 * Loads the compact card search index once per card-database version and keeps it in
 * IndexedDB (E2-4), so search is instant and works on a slow hotel connection after the
 * first visit.
 */

const DB_NAME = "commander-platform";
const STORE = "card-index";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear(); // keep only the latest version
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function loadIndex(status: CardSyncStatus): Promise<CardSearchIndex> {
  const version = status.version!;
  const cached = await idbGet<SearchEntry[]>(version).catch(() => undefined);
  if (cached) return new CardSearchIndex(cached);
  const chunks = await Promise.all(
    Array.from({ length: status.index_chunks }, (_, i) => api.cardIndexChunk(i, version)),
  );
  const entries = chunks.flat();
  await idbPut(version, entries).catch(() => undefined);
  return new CardSearchIndex(entries);
}

/** Offline fallback: whatever index version this device last stored. */
async function cachedIndex(): Promise<{ version: string; entries: SearchEntry[] } | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        resolve(cur ? { version: String(cur.key), entries: cur.value as SearchEntry[] } : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

let pending: Promise<{ index: CardSearchIndex | null; status: CardSyncStatus }> | null = null;

function getIndex() {
  pending ??= api.cardStatus().then(
    async (status) => ({
      status,
      index: status.version && status.index_chunks > 0 ? await loadIndex(status) : null,
    }),
    async (err) => {
      const cached = await cachedIndex();
      if (!cached) throw err;
      const status: CardSyncStatus = { version: cached.version, last_sync: null, cards: cached.entries.length, index_chunks: 0 };
      return { status, index: new CardSearchIndex(cached.entries) };
    },
  );
  pending.catch(() => (pending = null));
  return pending;
}

export type CardIndexState =
  | { state: "loading" }
  | { state: "empty" }
  | { state: "error" }
  | { state: "ready"; index: CardSearchIndex; status: CardSyncStatus };

export function useCardIndex(): CardIndexState {
  const [s, setS] = useState<CardIndexState>({ state: "loading" });
  useEffect(() => {
    let live = true;
    getIndex()
      .then(({ index, status }) => live && setS(index ? { state: "ready", index, status } : { state: "empty" }))
      .catch(() => live && setS({ state: "error" }));
    return () => {
      live = false;
    };
  }, []);
  return s;
}
