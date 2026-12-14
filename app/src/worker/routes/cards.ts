import { Hono } from "hono";
import { cardImage, type CardBatchResponse, type CardRecord, type CardSummary, type CardSyncStatus } from "@cp/shared";
import type { AppEnv } from "../env.js";

export const cards = new Hono<AppEnv>();

const MAX_BATCH = 50; // D1 allows 100 bound parameters per query.
const ORACLE_ID = /^[0-9a-f-]{36}$/;

function toSummary({ card }: CardRecord): CardSummary {
  return {
    oracle_id: card.oracle_id,
    name: card.name,
    mana_cost: card.mana_cost,
    cmc: card.cmc,
    type_line: card.type_line,
    color_identity: card.color_identity,
    commander_legality: card.commander_legality,
    image_small: cardImage(card, "small"),
    image_normal: cardImage(card, "normal"),
    image_large: cardImage(card, "large"),
    back_image_normal: card.card_faces?.[1]?.image_uris?.normal,
    oracle_text: card.oracle_text,
    power: card.power ?? card.card_faces?.[0]?.power,
    toughness: card.toughness ?? card.card_faces?.[0]?.toughness,
    loyalty: card.loyalty ?? card.card_faces?.[0]?.loyalty,
    layout: card.layout,
    keywords: card.keywords,
  };
}

async function readMeta(db: D1Database): Promise<Record<string, string>> {
  const { results } = await db.prepare("SELECT key, value FROM meta").all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

/** GET /api/cards/status: card database version, for client cache keys. */
cards.get("/status", async (c) => {
  const meta = await readMeta(c.env.DB);
  return c.json<CardSyncStatus>({
    version: meta.index_version ?? null,
    last_sync: meta.last_sync ?? null,
    cards: Number(meta.card_count ?? 0),
    index_chunks: Number(meta.index_chunks ?? 0),
  });
});

/**
 * GET /api/cards/index/:chunk?v=<version>
 * One chunk of the compact search index (JSON array of SearchEntry). Responses are immutable
 * per version, so browsers cache them; the client also keeps them in IndexedDB.
 */
cards.get("/index/:chunk{[0-9]+}", async (c) => {
  const row = await c.env.DB.prepare("SELECT data FROM search_index WHERE chunk = ?")
    .bind(Number(c.req.param("chunk")))
    .first<{ data: string }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  c.header("Cache-Control", c.req.query("v") ? "private, max-age=31536000, immutable" : "private, no-cache");
  c.header("Content-Type", "application/json");
  return c.body(row.data);
});

/** GET /api/cards?ids=a,b,c: summaries with image URLs for up to 50 cards, in the order asked. */
cards.get("/", async (c) => {
  const ids = [...new Set((c.req.query("ids") ?? "").split(",").filter((id) => ORACLE_ID.test(id)))].slice(0, MAX_BATCH);
  if (ids.length === 0) return c.json<CardBatchResponse>({ cards: [] });
  const { results } = await c.env.DB.prepare(`SELECT oracle_id, data FROM cards WHERE oracle_id IN (${ids.map(() => "?").join(",")})`)
    .bind(...ids)
    .all<{ oracle_id: string; data: string }>();
  const byId = new Map(results.map((r) => [r.oracle_id, r.data]));
  const out = ids.flatMap((id) => {
    const data = byId.get(id);
    return data ? [toSummary(JSON.parse(data) as CardRecord)] : [];
  });
  c.header("Cache-Control", "private, max-age=3600");
  return c.json<CardBatchResponse>({ cards: out });
});

/** GET /api/cards/:oracleId: full card with rulings. */
cards.get("/:oracleId", async (c) => {
  const id = c.req.param("oracleId");
  if (!ORACLE_ID.test(id)) return c.json({ error: "not_found" }, 404);
  const row = await c.env.DB.prepare("SELECT data FROM cards WHERE oracle_id = ?").bind(id).first<{ data: string }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  c.header("Cache-Control", "private, max-age=3600");
  c.header("Content-Type", "application/json");
  // Stored JSON is already the CardDetailResponse shape ({ card, rulings }).
  return c.body(row.data);
});
