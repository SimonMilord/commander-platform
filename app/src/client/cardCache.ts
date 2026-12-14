import { useEffect, useState } from "react";
import type { CardSummary } from "@cp/shared";
import { api } from "./api";

/**
 * Batched, cached card summaries (images, text) by oracle id. Many components ask for cards at
 * once; requests within a tick are merged into batches of 50 (one D1 read each).
 */
const cache = new Map<string, CardSummary>();
const waiting = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const ids = [...waiting];
  waiting.clear();
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    api
      .cardsByIds(batch)
      .then((r) => {
        for (const c of r.cards) cache.set(c.oracle_id, c);
        listeners.forEach((l) => l());
      })
      .catch(() => undefined);
  }
}

export function requestCards(ids: Iterable<string>) {
  for (const id of ids) if (!cache.has(id)) waiting.add(id);
  if (waiting.size && !timer) timer = setTimeout(flush, 10);
}

export function getCachedCard(id: string): CardSummary | undefined {
  return cache.get(id);
}

/** Returns the summaries known so far; re-renders as batches arrive. */
export function useCards(ids: readonly string[]): Map<string, CardSummary> {
  const [, setTick] = useState(0);
  const key = ids.join(",");
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    requestCards(ids);
    return () => {
      listeners.delete(l);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const out = new Map<string, CardSummary>();
  for (const id of ids) {
    const c = cache.get(id);
    if (c) out.set(id, c);
  }
  return out;
}

export function useCard(id: string | null | undefined): CardSummary | undefined {
  return useCards(id ? [id] : []).get(id ?? "");
}
