/**
 * Card data as we store and serve it: a trimmed copy of Scryfall's Oracle card objects.
 * Scryfall's card object reference: https://scryfall.com/docs/api/cards
 */

export type Color = "W" | "U" | "B" | "R" | "G";
export const COLOR_ORDER: readonly Color[] = ["W", "U", "B", "R", "G"];

export interface CardImages {
  small?: string;
  normal?: string;
  large?: string;
  png?: string;
  art_crop?: string;
  border_crop?: string;
}

export interface CardFace {
  name: string;
  mana_cost: string;
  type_line: string;
  oracle_text: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  defense?: string;
  artist?: string;
  image_uris?: CardImages;
}

/** One row per Oracle ID (a unique card, not a printing). */
export interface Card {
  oracle_id: string;
  scryfall_id: string;
  name: string;
  layout: string;
  mana_cost: string;
  cmc: number;
  type_line: string;
  oracle_text: string;
  power?: string;
  toughness?: string;
  loyalty?: string;
  defense?: string;
  colors: Color[];
  color_identity: Color[];
  keywords: string[];
  produced_mana: string[];
  legalities: Record<string, string>;
  /** Scryfall's `legalities.commander`, copied out for fast filtering. */
  commander_legality: string;
  /** Present only when the source data carries Scryfall's game_changer flag. */
  game_changer: boolean | null;
  reserved: boolean;
  image_uris: CardImages | null;
  card_faces: CardFace[] | null;
  artist: string | null;
  set_code: string;
  set_name: string;
  rarity: string;
  released_at: string;
  scryfall_uri: string;
}

export interface Ruling {
  oracle_id: string;
  source: string;
  published_at: string;
  comment: string;
}

/** Lower-case, accent-free, punctuation-light form used for name search. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9/ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function sortColors(colors: readonly string[]): Color[] {
  return COLOR_ORDER.filter((c) => colors.includes(c));
}

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function pickImages(v: unknown): CardImages | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const out: CardImages = {};
  for (const k of ["small", "normal", "large", "png", "art_crop", "border_crop"] as const) {
    const s = str(o[k]);
    if (s) out[k] = s;
  }
  return out;
}

/** What one D1 `cards` row holds: the card and its rulings. */
export interface CardRecord {
  card: Card;
  rulings: Ruling[];
}

/** Layouts in the Oracle bulk file that are not playable deck cards. */
const NON_DECK_LAYOUTS = new Set(["art_series", "token", "double_faced_token", "emblem", "vanguard", "scheme", "planar"]);

export function isDeckCardLayout(layout: string): boolean {
  return !NON_DECK_LAYOUTS.has(layout);
}

/**
 * Turn a raw Scryfall card object into our stored shape.
 * Returns null for objects we do not keep (missing oracle_id at top level and on faces).
 */
export function trimScryfallCard(raw: Record<string, unknown>): Card | null {
  const faces = Array.isArray(raw.card_faces) ? (raw.card_faces as Record<string, unknown>[]) : null;
  const oracleId = str(raw.oracle_id) ?? (faces && str(faces[0]?.oracle_id));
  const id = str(raw.id);
  const name = str(raw.name);
  if (!oracleId || !id || !name) return null;

  const legalities = (raw.legalities && typeof raw.legalities === "object" ? raw.legalities : {}) as Record<string, string>;
  const gc = raw.game_changer;

  return {
    oracle_id: oracleId,
    scryfall_id: id,
    name,
    layout: str(raw.layout) ?? "normal",
    mana_cost: str(raw.mana_cost) ?? (faces ? faces.map((f) => str(f.mana_cost) ?? "").filter(Boolean).join(" // ") : ""),
    cmc: typeof raw.cmc === "number" ? raw.cmc : 0,
    type_line: str(raw.type_line) ?? (faces ? faces.map((f) => str(f.type_line) ?? "").join(" // ") : ""),
    oracle_text: str(raw.oracle_text) ?? (faces ? faces.map((f) => str(f.oracle_text) ?? "").join("\n//\n") : ""),
    power: str(raw.power),
    toughness: str(raw.toughness),
    loyalty: str(raw.loyalty),
    defense: str(raw.defense),
    colors: sortColors(Array.isArray(raw.colors) ? (raw.colors as string[]) : []),
    color_identity: sortColors(Array.isArray(raw.color_identity) ? (raw.color_identity as string[]) : []),
    keywords: Array.isArray(raw.keywords) ? (raw.keywords as string[]) : [],
    produced_mana: Array.isArray(raw.produced_mana) ? (raw.produced_mana as string[]) : [],
    legalities,
    commander_legality: legalities.commander ?? "not_legal",
    game_changer: typeof gc === "boolean" ? gc : null,
    reserved: raw.reserved === true,
    image_uris: pickImages(raw.image_uris) ?? null,
    card_faces: faces
      ? faces.map((f) => ({
          name: str(f.name) ?? "",
          mana_cost: str(f.mana_cost) ?? "",
          type_line: str(f.type_line) ?? "",
          oracle_text: str(f.oracle_text) ?? "",
          power: str(f.power),
          toughness: str(f.toughness),
          loyalty: str(f.loyalty),
          defense: str(f.defense),
          artist: str(f.artist),
          image_uris: pickImages(f.image_uris),
        }))
      : null,
    artist: str(raw.artist) ?? null,
    set_code: str(raw.set) ?? "",
    set_name: str(raw.set_name) ?? "",
    rarity: str(raw.rarity) ?? "",
    released_at: str(raw.released_at) ?? "",
    scryfall_uri: str(raw.scryfall_uri) ?? "",
  };
}

/** Front image for a card (first face for double-faced cards). */
export function cardImage(card: Pick<Card, "image_uris" | "card_faces">, size: keyof CardImages = "normal"): string | undefined {
  return card.image_uris?.[size] ?? card.card_faces?.[0]?.image_uris?.[size];
}
