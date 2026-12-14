import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { CardSummary } from "@cp/shared";
import { api } from "../api";
import { useCardIndex } from "../cardIndex";
import { ManaCost } from "../components/ManaCost";

export function CardsPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const idx = useCardIndex();
  const [images, setImages] = useState<Record<string, CardSummary>>({});

  // Name search runs locally over the cached index: no network round trip per keystroke.
  const hits = useMemo(
    () => (idx.state === "ready" && query.trim().length >= 2 ? idx.index.search(query, { limit: 24 }) : []),
    [idx, query],
  );

  useEffect(() => {
    setParams(query.trim() ? { q: query.trim() } : {}, { replace: true });
  }, [query, setParams]);

  // Fetch image URLs for the visible results (one D1 batch read).
  useEffect(() => {
    const missing = hits.map((h) => h.oracle_id).filter((id) => !images[id]);
    if (missing.length === 0) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api
        .cardsByIds(missing, ctrl.signal)
        .then((r) => setImages((prev) => ({ ...prev, ...Object.fromEntries(r.cards.map((c) => [c.oracle_id, c])) })))
        .catch(() => undefined);
    }, 120);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [hits, images]);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-2xl font-semibold">Cards</h1>
        {idx.state === "ready" && (
          <span className="text-xs text-ink-400">{idx.index.size.toLocaleString()} cards available offline</span>
        )}
      </div>
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search by name, e.g. Sol Ring"
        className="mt-5 w-full rounded-lg border border-ink-700 bg-ink-900 px-4 py-3 text-ink-50 placeholder:text-ink-400 focus:border-gold-500 focus:outline-none"
      />
      {idx.state === "loading" && <p className="mt-4 text-sm text-ink-400">Loading card database…</p>}
      {idx.state === "empty" && (
        <p className="mt-4 text-sm text-ink-400">The card database hasn't been synced yet. See docs/setup.md.</p>
      )}
      {idx.state === "error" && <p className="mt-4 text-sm text-red-300">Couldn't load the card database. Please refresh.</p>}
      {idx.state === "ready" && query.trim().length >= 2 && hits.length === 0 && (
        <p className="mt-4 text-sm text-ink-400">No cards found.</p>
      )}
      <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {hits.map((h) => {
          const img = images[h.oracle_id]?.image_normal;
          return (
            <li key={h.oracle_id}>
              <Link to={`/cards/${h.oracle_id}`} className="group block">
                {img ? (
                  <img
                    src={img}
                    alt={h.name}
                    loading="lazy"
                    className="aspect-[488/680] w-full rounded-[var(--radius-card)] bg-ink-800 shadow-lg transition group-hover:-translate-y-1 group-hover:shadow-2xl"
                  />
                ) : (
                  <div className="flex aspect-[488/680] flex-col justify-between rounded-[var(--radius-card)] bg-ink-800 p-3 text-sm">
                    <span className="font-medium">{h.name}</span>
                    <span className="text-xs text-ink-400">{h.type_line}</span>
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                  <span className="truncate text-ink-200 group-hover:text-ink-50">{h.name}</span>
                  <ManaCost cost={h.mana_cost} size={14} />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
