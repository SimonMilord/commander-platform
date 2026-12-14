import type { Color } from "./cards.js";
import { COLOR_ORDER } from "./cards.js";
import { FLAG_CAN_BE_COMMANDER, FLAG_COMMANDER_LEGAL, FLAG_GAME_CHANGER, FLAG_PARTNER, type CardSearchIndex, type SearchHit } from "./search.js";

/** One line of a deck: a card and how many copies. Names are kept for display and for re-matching. */
export interface DeckCard {
  oracle_id: string;
  name: string;
  qty: number;
}

/** What one deck version stores. */
export interface DeckContent {
  commanders: DeckCard[];
  cards: DeckCard[];
}

export interface DeckSummary {
  id: string;
  name: string;
  commander_names: string[];
  commander_ids: string[];
  color_identity: string;
  card_count: number;
  version: number;
  updated_at: string;
}

export interface DeckVersionInfo {
  version: number;
  note: string;
  card_count: number;
  created_at: string;
}

export interface DeckDetail extends DeckSummary {
  content: DeckContent;
  versions: DeckVersionInfo[];
}

export function deckCardCount(content: DeckContent): number {
  return [...content.commanders, ...content.cards].reduce((n, c) => n + c.qty, 0);
}

// ---------------------------------------------------------------------------
// Text import (E4-1): Moxfield / MTGO / Arena style lists.
// ---------------------------------------------------------------------------

export interface ParsedLine {
  qty: number;
  name: string;
  section: "commander" | "main" | "ignored";
  line: number;
  /** Marked as commander inline (e.g. "*CMDR*"). */
  commanderMark: boolean;
}

const SECTION_HEADERS: Record<string, ParsedLine["section"]> = {
  commander: "commander",
  commanders: "commander",
  deck: "main",
  main: "main",
  mainboard: "main",
  "main deck": "main",
  companion: "ignored",
  sideboard: "ignored",
  maybeboard: "ignored",
  considering: "ignored",
  tokens: "ignored",
  attractions: "ignored",
  stickers: "ignored",
};

/**
 * Parse pasted deck text. Accepts "1 Sol Ring", "1x Sol Ring", "Sol Ring",
 * "1 Sol Ring (CMM) 400 *F*", Arena-style "Commander" / "Deck" headers, "// Sideboard" comments
 * and "SIDEBOARD:" labels. Sideboard, maybeboard and token sections are ignored.
 */
export function parseDeckText(text: string): ParsedLine[] {
  const out: ParsedLine[] = [];
  let section: ParsedLine["section"] = "main";
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    let line = raw.trim();
    if (!line) return;
    const header = line.replace(/^\/\/\s*/, "").replace(/[:\s]+$/, "").replace(/\s*\(\d+\)$/, "").toLowerCase();
    if (header in SECTION_HEADERS) {
      section = SECTION_HEADERS[header]!;
      return;
    }
    if (line.startsWith("//") || line.startsWith("#")) return;
    const commanderMark = /\*CMDR\*/i.test(line);
    line = line
      .replace(/\*[A-Z]+\*/gi, "") // *F*, *E*, *CMDR*
      .replace(/\s+\[[^\]]*\]\s*$/, "") // [Category] tags
      .replace(/\s+\([A-Za-z0-9]{2,6}\)(\s+[\w★†-]+)?\s*$/, "") // (SET) 123
      .replace(/\s+#\S.*$/, "") // Moxfield #tags
      .trim();
    const m = /^(\d+)\s*x?\s+(.+)$/i.exec(line);
    const qty = m ? Number(m[1]) : 1;
    const name = (m ? m[2]! : line).trim();
    if (!name || qty <= 0) return;
    out.push({ qty, name, section, line: i + 1, commanderMark });
  });
  return out;
}

export interface ImportResult {
  content: DeckContent;
  unknown: ParsedLine[];
  /** True when no commander was marked and we picked or need one. */
  commanderGuessed: boolean;
}

function addCard(list: DeckCard[], hit: SearchHit, qty: number) {
  const existing = list.find((c) => c.oracle_id === hit.oracle_id);
  if (existing) existing.qty += qty;
  else list.push({ oracle_id: hit.oracle_id, name: hit.name, qty });
}

/** Match parsed lines against the card index. */
export function resolveDeck(lines: ParsedLine[], index: CardSearchIndex): ImportResult {
  const content: DeckContent = { commanders: [], cards: [] };
  const unknown: ParsedLine[] = [];
  for (const l of lines) {
    if (l.section === "ignored") continue;
    const hit = index.findByName(l.name);
    if (!hit) {
      unknown.push(l);
      continue;
    }
    if (l.section === "commander" || l.commanderMark) addCard(content.commanders, hit, l.qty);
    else addCard(content.cards, hit, l.qty);
  }
  const commanderGuessed = content.commanders.length === 0;
  return { content, unknown, commanderGuessed };
}

/**
 * Parse and resolve in one step. When nothing is marked as commander, and the last card line is a
 * single possible commander separated from the rest by a blank line (as in some plain-text
 * exports), it becomes the commander. Otherwise the user picks one in the editor.
 */
export function resolveDeckText(text: string, index: CardSearchIndex): ImportResult {
  const lines = parseDeckText(text);
  const result = resolveDeck(lines, index);
  if (result.content.commanders.length === 0) {
    const rows = text.split(/\r?\n/);
    const last = [...lines].reverse().find((l) => l.section === "main");
    if (last && last.qty === 1) {
      const before = rows.slice(0, last.line - 1);
      const prevNonEmpty = before.reverse().findIndex((r) => r.trim() !== "");
      const hit = index.findByName(last.name);
      if (prevNonEmpty > 0 && hit && hit.flags & FLAG_CAN_BE_COMMANDER) moveToCommanders(result.content, hit.oracle_id);
    }
  }
  return result;
}

export function moveToCommanders(content: DeckContent, oracleId: string): void {
  const i = content.cards.findIndex((c) => c.oracle_id === oracleId);
  if (i < 0) return;
  const card = content.cards[i]!;
  if (card.qty > 1) card.qty -= 1;
  else content.cards.splice(i, 1);
  content.commanders.push({ ...card, qty: 1 });
}

export function moveToMain(content: DeckContent, oracleId: string): void {
  const i = content.commanders.findIndex((c) => c.oracle_id === oracleId);
  if (i < 0) return;
  const [card] = content.commanders.splice(i, 1);
  const existing = content.cards.find((c) => c.oracle_id === oracleId);
  if (existing) existing.qty += 1;
  else content.cards.push({ ...card!, qty: 1 });
}

export function exportDeckText(content: DeckContent): string {
  const lines = ["Commander", ...content.commanders.map((c) => `${c.qty} ${c.name}`), "", "Deck"];
  for (const c of [...content.cards].sort((a, b) => a.name.localeCompare(b.name))) lines.push(`${c.qty} ${c.name}`);
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Validation (E4-6). Rules: Commander format page and Comprehensive Rules section 903.
// ---------------------------------------------------------------------------

export interface DeckIssue {
  level: "error" | "warning";
  message: string;
  oracle_id?: string;
}

export function deckColorIdentity(content: DeckContent, index: CardSearchIndex): Color[] {
  const set = new Set<string>();
  for (const c of content.commanders) for (const col of index.get(c.oracle_id)?.color_identity ?? []) set.add(col);
  return COLOR_ORDER.filter((c) => set.has(c));
}

export function validateDeck(content: DeckContent, index: CardSearchIndex): DeckIssue[] {
  const issues: DeckIssue[] = [];
  const total = deckCardCount(content);
  if (content.commanders.length === 0) issues.push({ level: "error", message: "Choose a commander." });
  if (content.commanders.length > 2) issues.push({ level: "error", message: "A deck can have at most two commanders." });
  if (total !== 100) issues.push({ level: "error", message: `The deck has ${total} cards; Commander decks have exactly 100 including the commander.` });

  for (const c of content.commanders) {
    const hit = index.get(c.oracle_id);
    if (hit && !(hit.flags & FLAG_CAN_BE_COMMANDER)) {
      issues.push({ level: "error", message: `${c.name} can't be a commander (it isn't a legendary creature).`, oracle_id: c.oracle_id });
    }
  }
  if (content.commanders.length === 2) {
    const both = content.commanders.map((c) => index.get(c.oracle_id));
    if (both.some((h) => h && !(h.flags & FLAG_PARTNER))) {
      issues.push({ level: "warning", message: "Two commanders need a pairing ability such as Partner or Choose a Background." });
    }
  }

  const identity = new Set<string>(deckColorIdentity(content, index));
  const seen = new Map<string, number>();
  for (const c of [...content.commanders, ...content.cards]) seen.set(c.oracle_id, (seen.get(c.oracle_id) ?? 0) + c.qty);
  for (const [id, qty] of seen) {
    const hit = index.get(id);
    if (!hit) continue;
    if (!(hit.flags & FLAG_COMMANDER_LEGAL)) issues.push({ level: "error", message: `${hit.name} is not legal in Commander.`, oracle_id: id });
    if (hit.copy_limit !== 0 && qty > hit.copy_limit) {
      issues.push({ level: "error", message: `${hit.name}: ${qty} copies (limit ${hit.copy_limit}).`, oracle_id: id });
    }
    if (content.commanders.length > 0 && hit.color_identity.some((col) => !identity.has(col))) {
      issues.push({ level: "error", message: `${hit.name} is outside the commander's color identity.`, oracle_id: id });
    }
  }
  return issues;
}

/**
 * Rough bracket hint from the Game Changers count only (Brackets 1-2: none, 3: up to three,
 * 4-5: any). Real brackets also weigh combos, mass land denial and extra turns.
 */
export function bracketHint(content: DeckContent, index: CardSearchIndex): { gameChangers: string[]; hint: string } {
  const gameChangers = [...content.commanders, ...content.cards]
    .filter((c) => (index.get(c.oracle_id)?.flags ?? 0) & FLAG_GAME_CHANGER)
    .map((c) => c.name);
  const hint = gameChangers.length === 0 ? "1-2 (no Game Changers)" : gameChangers.length <= 3 ? "3 (up to three Game Changers)" : "4+ (more than three Game Changers)";
  return { gameChangers, hint };
}

// ---------------------------------------------------------------------------
// Stats (E4-5)
// ---------------------------------------------------------------------------

export const TYPE_ORDER = ["Creature", "Planeswalker", "Battle", "Instant", "Sorcery", "Artifact", "Enchantment", "Land", "Other"] as const;
export type CardTypeGroup = (typeof TYPE_ORDER)[number];

/** Group a card by its main type, front face only. Lands win (so artifact lands count as lands). */
export function typeGroup(typeLine: string): CardTypeGroup {
  const front = typeLine.split(" // ")[0]!;
  if (/\bLand\b/.test(front)) return "Land";
  for (const t of TYPE_ORDER) if (new RegExp(`\\b${t}\\b`).test(front)) return t;
  return "Other";
}

export interface DeckStats {
  /** Non-land cards by mana value: index 0..6, 7 = "7+". */
  curve: number[];
  types: Record<CardTypeGroup, number>;
  /** Colored mana symbols in costs (hybrid counts for both). */
  pips: Record<Color, number>;
  lands: number;
  nonLands: number;
  averageManaValue: number;
}

export function deckStats(content: DeckContent, index: CardSearchIndex, includeCommanders = true): DeckStats {
  const curve = new Array(8).fill(0) as number[];
  const types = Object.fromEntries(TYPE_ORDER.map((t) => [t, 0])) as Record<CardTypeGroup, number>;
  const pips: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 };
  let lands = 0;
  let nonLands = 0;
  let mvTotal = 0;
  const list = includeCommanders ? [...content.commanders, ...content.cards] : content.cards;
  for (const c of list) {
    const hit = index.get(c.oracle_id);
    if (!hit) continue;
    const group = typeGroup(hit.type_line);
    types[group] += c.qty;
    if (group === "Land") {
      lands += c.qty;
    } else {
      nonLands += c.qty;
      curve[Math.min(7, Math.floor(hit.cmc))]! += c.qty;
      mvTotal += hit.cmc * c.qty;
    }
    for (const m of hit.mana_cost.matchAll(/\{([^}]+)\}/g)) {
      for (const col of COLOR_ORDER) if (m[1]!.split("/").includes(col)) pips[col] += c.qty;
    }
  }
  return { curve, types, pips, lands, nonLands, averageManaValue: nonLands ? mvTotal / nonLands : 0 };
}

// ---------------------------------------------------------------------------
// Version diff (E4-4)
// ---------------------------------------------------------------------------

export interface DeckDiffLine {
  oracle_id: string;
  name: string;
  before: number;
  after: number;
}

export function diffDecks(before: DeckContent, after: DeckContent): DeckDiffLine[] {
  const count = (c: DeckContent) => {
    const m = new Map<string, { name: string; qty: number }>();
    for (const x of [...c.commanders, ...c.cards]) {
      const prev = m.get(x.oracle_id);
      m.set(x.oracle_id, { name: x.name, qty: (prev?.qty ?? 0) + x.qty });
    }
    return m;
  };
  const a = count(before);
  const b = count(after);
  const out: DeckDiffLine[] = [];
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(id)?.qty ?? 0;
    const y = b.get(id)?.qty ?? 0;
    if (x !== y) out.push({ oracle_id: id, name: (b.get(id) ?? a.get(id))!.name, before: x, after: y });
  }
  const cmdChanged = before.commanders.map((c) => c.oracle_id).sort().join() !== after.commanders.map((c) => c.oracle_id).sort().join();
  if (cmdChanged && out.length === 0) {
    for (const c of after.commanders) out.push({ oracle_id: c.oracle_id, name: `${c.name} (now commander)`, before: 1, after: 1 });
  }
  return out.sort((p, q) => q.after - q.before - (p.after - p.before) || p.name.localeCompare(q.name));
}

/** Basic shape check for content coming from a client. */
export function isDeckContent(v: unknown): v is DeckContent {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  const okList = (l: unknown) =>
    Array.isArray(l) &&
    l.length <= 250 &&
    l.every(
      (c) =>
        c &&
        typeof c === "object" &&
        typeof (c as DeckCard).oracle_id === "string" &&
        /^[0-9a-f-]{36}$/.test((c as DeckCard).oracle_id) &&
        typeof (c as DeckCard).name === "string" &&
        (c as DeckCard).name.length <= 200 &&
        Number.isInteger((c as DeckCard).qty) &&
        (c as DeckCard).qty > 0 &&
        (c as DeckCard).qty <= 250,
    );
  return okList(o.commanders) && okList(o.cards) && (o.commanders as unknown[]).length <= 4;
}
