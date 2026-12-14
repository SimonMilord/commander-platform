import { useState } from "react";

/**
 * Mana value curve: one series, so one color and no legend. Bars have 4px rounded tops on a
 * shared baseline, a 2px gap between bars, direct count labels, and a hover tooltip.
 */
export function ManaCurve({ curve }: { curve: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...curve);
  const labels = ["0", "1", "2", "3", "4", "5", "6", "7+"];
  return (
    <figure>
      <figcaption className="sr-only">Non-land cards by mana value</figcaption>
      <div className="flex h-36 items-end gap-[2px]" role="list">
        {curve.map((n, i) => (
          <div
            key={i}
            role="listitem"
            aria-label={`Mana value ${labels[i]}: ${n} cards`}
            className="relative flex h-full flex-1 flex-col justify-end"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="mb-1 text-center text-xs tabular-nums text-ink-200">{n > 0 ? n : ""}</span>
            <div
              className={`rounded-t-[4px] transition-colors ${hover === i ? "bg-gold-400" : "bg-gold-500"}`}
              style={{ height: `${(n / max) * 100}%`, minHeight: n > 0 ? 2 : 0 }}
            />
            {hover === i && (
              <div className="absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-md border border-ink-700 bg-ink-900 px-2 py-1 text-xs text-ink-50 shadow-lg">
                MV {labels[i]}: {n} {n === 1 ? "card" : "cards"}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] border-t border-ink-700 pt-1">
        {labels.map((l) => (
          <span key={l} className="flex-1 text-center text-xs text-ink-400">
            {l}
          </span>
        ))}
      </div>
    </figure>
  );
}
