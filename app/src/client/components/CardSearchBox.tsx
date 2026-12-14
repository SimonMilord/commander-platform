import { useMemo, useState } from "react";
import type { SearchHit, SearchOptions } from "@cp/shared";
import { useCardIndex } from "../cardIndex";
import { ManaCost } from "./ManaCost";

/** Autocomplete over the local card index. Enter picks the first result. */
export function CardSearchBox({
  onPick,
  placeholder = "Add a card…",
  options,
}: {
  onPick: (hit: SearchHit) => void;
  placeholder?: string;
  options?: SearchOptions;
}) {
  const idx = useCardIndex();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const hits = useMemo(
    () => (idx.state === "ready" && q.trim().length >= 2 ? idx.index.search(q, { limit: 8, ...options }) : []),
    [idx, q, options],
  );
  const pick = (h: SearchHit) => {
    onPick(h);
    setQ("");
    setActive(0);
  };
  return (
    <div className="relative">
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, hits.length - 1));
          else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          else if (e.key === "Enter" && hits[active]) {
            e.preventDefault();
            pick(hits[active]!);
          } else if (e.key === "Escape") setQ("");
        }}
        placeholder={idx.state === "ready" ? placeholder : "Loading cards…"}
        disabled={idx.state !== "ready"}
        className="w-full rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm text-ink-50 placeholder:text-ink-400 focus:border-gold-500 focus:outline-none"
      />
      {hits.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-ink-700 bg-ink-900 shadow-2xl">
          {hits.map((h, i) => (
            <li key={h.oracle_id}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(h);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${i === active ? "bg-ink-800" : ""}`}
              >
                <span className="truncate">
                  {h.name} <span className="text-ink-400">· {h.type_line}</span>
                </span>
                <ManaCost cost={h.mana_cost} size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
