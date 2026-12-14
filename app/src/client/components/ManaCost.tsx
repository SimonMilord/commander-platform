/**
 * Renders a mana cost like "{2}{W}{U/P}" with Scryfall's symbol SVGs
 * (https://scryfall.com/docs/api/card-symbols). Symbol file names drop the braces and slashes.
 */
export function ManaCost({ cost, size = 16 }: { cost: string; size?: number }) {
  if (!cost) return null;
  const parts = cost.split(" // ");
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {parts.map((part, i) => (
        <span key={i} className="inline-flex items-center gap-0.5">
          {i > 0 && <span className="mx-1 text-ink-400">//</span>}
          {[...part.matchAll(/\{([^}]+)\}/g)].map((m, j) => {
            const sym = m[1]!;
            return (
              <img
                key={j}
                src={`https://svgs.scryfall.io/card-symbols/${sym.replace(/\//g, "")}.svg`}
                alt={`{${sym}}`}
                title={`{${sym}}`}
                width={size}
                height={size}
                loading="lazy"
              />
            );
          })}
        </span>
      ))}
    </span>
  );
}

/** Oracle text with inline mana symbols. */
export function OracleText({ text }: { text: string }) {
  return (
    <div className="space-y-2 leading-relaxed">
      {text.split("\n").map((line, i) => (
        <p key={i}>
          {line.split(/(\{[^}]+\})/g).map((chunk, j) =>
            /^\{[^}]+\}$/.test(chunk) ? <ManaCost key={j} cost={chunk} size={15} /> : <span key={j}>{chunk}</span>,
          )}
        </p>
      ))}
    </div>
  );
}
