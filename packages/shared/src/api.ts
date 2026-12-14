import type { Card, Color, Ruling } from "./cards.js";

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
}

export interface MeResponse {
  user: User | null;
}

/** Light card shape with images, for result grids (GET /api/cards?ids=...). */
export interface CardSummary {
  oracle_id: string;
  name: string;
  mana_cost: string;
  cmc: number;
  type_line: string;
  color_identity: Color[];
  commander_legality: string;
  image_small?: string;
  image_normal?: string;
}

export interface CardBatchResponse {
  cards: CardSummary[];
}

export interface CardDetailResponse {
  card: Card;
  rulings: Ruling[];
}

/** GET /api/cards/status */
export interface CardSyncStatus {
  /** Changes whenever the search index changes; used as a cache key by clients. */
  version: string | null;
  last_sync: string | null;
  cards: number;
  index_chunks: number;
}
