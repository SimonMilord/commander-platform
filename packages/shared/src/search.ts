import { normalizeName, isDeckCardLayout, type Card, type Color } from "./cards.js";

/**
 * Compact search index entry, shipped to the browser so name search and autocomplete
 * run locally with no network round trip. Tuple keeps the payload small.
 * [oracle_id, name, mana_cost, type_line, cmc, color_identity ("WUB"), flags, edhrec_rank (0 = none), copy_limit]
 * flags: see FLAG_* below. copy_limit: 1 normally, 0 = any number, N = "up to N" (rule 903.5b and card text).
 */
export type SearchEntry = [string, string, string, string, number, string, number, number, number];

export const FLAG_COMMANDER_LEGAL = 1;
export const FLAG_DECK_CARD = 2;
export const FLAG_CAN_BE_COMMANDER = 4;
export const FLAG_GAME_CHANGER = 8;
export const FLAG_PARTNER = 16;

const WORD_NUMBERS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/** How many copies a Commander deck may hold: basic lands and "any number" cards are unlimited (0). */
export function copyLimit(card: Pick<Card, "type_line" | "oracle_text">): number {
  if (/\bBasic\b/.test(card.type_line) && /\bLand\b/.test(card.type_line)) return 0;
  if (/A deck can have any number of cards named/i.test(card.oracle_text)) return 0;
  const m = /A deck can have up to (\w+) cards named/i.exec(card.oracle_text);
  if (m) return WORD_NUMBERS[m[1]!.toLowerCase()] ?? (Number(m[1]) || 1);
  return 1;
}

/** Partner-style pairing keywords that allow two commanders (rule 702.124 and related). */
export function hasPartnerAbility(card: Pick<Card, "keywords" | "oracle_text" | "type_line">): boolean {
  if (card.keywords.some((k) => /^(Partner|Friends forever|Choose a background|Doctor's companion)/i.test(k))) return true;
  if (/^Partner\b|\bPartner with\b|Choose a Background|Friends forever|Doctor's companion/im.test(card.oracle_text)) return true;
  return /\bBackground\b/.test(card.type_line);
}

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
  if (card.game_changer) flags |= FLAG_GAME_CHANGER;
  if (hasPartnerAbility(card)) flags |= FLAG_PARTNER;
  return [
    card.oracle_id,
    card.name,
    card.mana_cost,
    card.type_line,
    card.cmc,
    card.color_identity.join(""),
    flags,
    edhrecRank ?? 0,
    copyLimit(card),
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
  copy_limit: number;
}

export function entryToHit(e: SearchEntry): SearchHit {
  return {
    oracle_id: e[0],
    name: e[1],
    mana_cost: e[2],
    type_line: e[3],
    cmc: e[4],
    color_identity: e[5].split("") as Color[],
    flags: e[6],
    copy_limit: e[8] ?? 1,
  };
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
  private readonly byId = new Map<string, SearchEntry>();
  private readonly byName = new Map<string, SearchEntry>();

  constructor(public readonly entries: SearchEntry[]) {
    this.norm = entries.map((e) => normalizeName(e[1]));
    for (const e of entries) {
      this.byId.set(e[0], e);
      const deckCard = (e[6] & FLAG_DECK_CARD) !== 0;
      // Full name, and the front face name for double-faced/split cards ("Delver of Secrets").
      const keys = [normalizeName(e[1]), normalizeName(e[1].split(" // ")[0]!)];
      for (const k of keys) {
        const prev = this.byName.get(k);
        // Prefer real deck cards over tokens with the same name.
        if (!prev || (deckCard && !(prev[6] & FLAG_DECK_CARD))) this.byName.set(k, e);
      }
    }
  }

  get(oracleId: string): SearchHit | undefined {
    const e = this.byId.get(oracleId);
    return e ? entryToHit(e) : undefined;
  }

  /** Exact name lookup (case/accents/punctuation-insensitive; "A // B", "A/B" and front face "A" all work). */
  findByName(name: string): SearchHit | undefined {
    const cleaned = name.replace(/\s*\/\/?\s*/g, " // ");
    const e = this.byName.get(normalizeName(cleaned)) ?? this.byName.get(normalizeName(name));
    return e ? entryToHit(e) : undefined;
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
    return scored.slice(0, limit).map(({ i }) => entryToHit(this.entries[i]!));
  }
}
