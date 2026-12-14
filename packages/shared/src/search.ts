import { normalizeName, isDeckCardLayout, type Card, type Color } from "./cards.js";

/**
 * Compact search index entry, shipped to the browser so name search and autocomplete
 * run locally with no network round trip. Tuple keeps the payload small.
 * [oracle_id, name, mana_cost, type_line, cmc, color_identity ("WUB"), flags, edhrec_rank (0 = none)]
 * flags bit 0: legal in Commander, bit 1: deck card (not a token/emblem/etc.), bit 2: can be a commander.
 */
export type SearchEntry = [string, string, string, string, number, string, number, number];

export const FLAG_COMMANDER_LEGAL = 1;
export const FLAG_DECK_CARD = 2;
export const FLAG_CAN_BE_COMMANDER = 4;

/**
 * Rule 903.3: a commander is a legendary creature (or a card that says it can be your commander).
 * Backgrounds are included because "Choose a Background" pairs them as a second commander.
 */
export function canBeCommander(card: Pick<Card, "type_line" | "oracle_text" | "card_faces">): boolean {
  const front = card.card_faces?.[0]?.type_line ?? card.type_line;
  if (/Legendary/.test(front) && /Creature/.test(front)) return true;
  if (/Legendary/.test(front) && /Background/.test(front)) return true;
  return /can be your commander/i.test(card.oracle_text);
}

export function toSearchEntry(card: Card, edhrecRank: number | null): SearchEntry {
  let flags = 0;
  if (card.commander_legality === "legal") flags |= FLAG_COMMANDER_LEGAL;
  if (isDeckCardLayout(card.layout)) flags |= FLAG_DECK_CARD;
  if (canBeCommander(card)) flags |= FLAG_CAN_BE_COMMANDER;
  return [
    card.oracle_id,
    card.name,
    card.mana_cost,
    card.type_line,
    card.cmc,
    card.color_identity.join(""),
    flags,
    edhrecRank ?? 0,
  ];
}

export interface SearchHit {
  oracle_id: string;
  name: string;
  mana_cost: string;
  type_line: string;
  cmc: number;
  color_identity: Color[];
  flags: number;
}

export interface SearchOptions {
  limit?: number;
  /** Only cards that may go in a deck (default true). */
  deckCardsOnly?: boolean;
  /** Only cards legal in Commander. */
  commanderLegal?: boolean;
  /** Only cards that can be a commander. */
  commanders?: boolean;
}

/** Prepared index: normalized names computed once. */
export class CardSearchIndex {
  private readonly norm: string[];

  constructor(public readonly entries: SearchEntry[]) {
    this.norm = entries.map((e) => normalizeName(e[1]));
  }

  get size(): number {
    return this.entries.length;
  }

  /**
   * Every query word must appear in the name. Ranking: whole-name prefix, then a word starting
   * with the first query word, then anywhere; ties broken by EDHREC popularity, then name.
   */
  search(query: string, opts: SearchOptions = {}): SearchHit[] {
    const q = normalizeName(query);
    if (!q) return [];
    const words = q.split(" ");
    const first = words[0]!;
    const limit = opts.limit ?? 20;
    const deckOnly = opts.deckCardsOnly ?? true;
    const scored: { i: number; score: number }[] = [];

    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i]!;
      const flags = e[6];
      if (deckOnly && !(flags & FLAG_DECK_CARD)) continue;
      if (opts.commanderLegal && !(flags & FLAG_COMMANDER_LEGAL)) continue;
      if (opts.commanders && !(flags & FLAG_CAN_BE_COMMANDER)) continue;
      const n = this.norm[i]!;
      if (!words.every((w) => n.includes(w))) continue;
      const tier = n === q ? 0 : n.startsWith(q) ? 1 : n.startsWith(first) || n.includes(` ${first}`) ? 2 : 3;
      const rank = e[7] || 999_999;
      scored.push({ i, score: tier * 1_000_000 + rank });
    }

    scored.sort((a, b) => a.score - b.score || this.entries[a.i]![1].localeCompare(this.entries[b.i]![1]));
    return scored.slice(0, limit).map(({ i }) => {
      const e = this.entries[i]!;
      return {
        oracle_id: e[0],
        name: e[1],
        mana_cost: e[2],
        type_line: e[3],
        cmc: e[4],
        color_identity: e[5].split("") as Color[],
        flags: e[6],
      };
    });
  }
}
