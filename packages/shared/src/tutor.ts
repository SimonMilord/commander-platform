/**
 * Helpers for "search your library" effects: fetch lands, tutors, land ramp.
 * Reads the Oracle text to pre-fill the library search; the player still picks the card.
 */

export interface LibrarySearch {
  /** What to look for, e.g. "Swamp or Forest", "basic land", "" for any card. */
  filter: string;
  /** Where the text puts the card. */
  to: "battlefield" | "hand" | "library";
  /** "put it onto the battlefield tapped" */
  tapped: boolean;
  /** The ability needs the permanent sacrificed as a cost (fetch lands, Evolving Wilds). */
  sacrifice: boolean;
}

/** Returns the first "Search your library for …" in the text, or null. `~` or the card name may stand for the card itself. */
export function librarySearchFor(oracleText: string): LibrarySearch | null {
  for (const line of oracleText.split("\n")) {
    const m = /search your library for (?:an?|one|two|three|up to (?:one|two|three|four|\w+)|any number of) (?:([^,.]+?) )??cards?\b(.*)/i.exec(line);
    if (!m) continue;
    const rest = m[2] ?? "";
    const to = /onto the battlefield/i.test(rest) ? "battlefield" : /into your hand/i.test(rest) ? "hand" : /on top|top of your library/i.test(rest) ? "library" : "hand";
    return {
      filter: cleanFilter(m[1] ?? ""),
      to,
      tapped: to === "battlefield" && /onto the battlefield tapped/i.test(rest),
      sacrifice: /(^|,\s*|\{T\},\s*)Sacrifice (~|this|it|[A-Z][^,:]*):/i.test(line) || /^[^:]*\bSacrifice\b[^:]*:/i.test(line),
    };
  }
  return null;
}

function cleanFilter(raw: string): string {
  // "basic land", "Swamp or Forest", "creature", "artifact or enchantment", "" (just "a card")
  return raw
    .replace(/\bwith [^,]*$/i, "")
    .replace(/\b(card|cards)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** True if a card matches the filter: any " or " alternative whose words all appear in its name or type line. */
export function matchesLibraryFilter(filter: string, name: string, typeLine: string): boolean {
  const f = filter.trim().toLowerCase();
  if (!f) return true;
  const hay = `${name} ${typeLine}`.toLowerCase();
  return f
    .split(/\s+or\s+|,\s*/)
    .map((alt) => alt.split(/\s+/).filter(Boolean))
    .some((words) => words.length > 0 && words.every((w) => hay.includes(w)));
}
