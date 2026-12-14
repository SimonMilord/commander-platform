import { Hono } from "hono";
import { deckCardCount, isDeckContent, type DeckContent, type DeckDetail, type DeckSummary, type DeckVersionInfo } from "@cp/shared";
import type { AppEnv } from "../env.js";

export const decks = new Hono<AppEnv>();

interface DeckRow {
  id: string;
  owner_id: string;
  name: string;
  commander_ids: string;
  commander_names: string;
  color_identity: string;
  card_count: number;
  version: number;
  created_at: string;
  updated_at: string;
}

function toSummary(r: DeckRow): DeckSummary {
  return {
    id: r.id,
    name: r.name,
    commander_ids: JSON.parse(r.commander_ids) as string[],
    commander_names: JSON.parse(r.commander_names) as string[],
    color_identity: r.color_identity,
    card_count: r.card_count,
    version: r.version,
    updated_at: r.updated_at,
  };
}

function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/\s+/g, " ").slice(0, 80);
  return s || null;
}

function cleanNote(v: unknown): string {
  return typeof v === "string" ? v.trim().slice(0, 200) : "";
}

function cleanIdentity(v: unknown): string {
  return typeof v === "string" ? v.replace(/[^WUBRG]/g, "").slice(0, 5) : "";
}

async function ownedDeck(c: { env: AppEnv["Bindings"]; var: AppEnv["Variables"] }, id: string): Promise<DeckRow | null> {
  return c.env.DB.prepare("SELECT * FROM decks WHERE id = ? AND owner_id = ?").bind(id, c.var.user!.id).first<DeckRow>();
}

decks.get("/", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM decks WHERE owner_id = ? ORDER BY updated_at DESC")
    .bind(c.var.user!.id)
    .all<DeckRow>();
  return c.json({ decks: results.map(toSummary) });
});

/** POST /api/decks { name, content, color_identity, note? } */
decks.post("/", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = cleanName(body.name);
  if (!name || !isDeckContent(body.content)) return c.json({ error: "invalid_deck" }, 400);
  const content = body.content as DeckContent;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const count = deckCardCount(content);
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO decks (id, owner_id, name, commander_ids, commander_names, color_identity, card_count, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).bind(
      id,
      c.var.user!.id,
      name,
      JSON.stringify(content.commanders.map((x) => x.oracle_id)),
      JSON.stringify(content.commanders.map((x) => x.name)),
      cleanIdentity(body.color_identity),
      count,
      now,
      now,
    ),
    c.env.DB.prepare("INSERT INTO deck_versions (deck_id, version, content, note, card_count, created_at) VALUES (?, 1, ?, ?, ?, ?)").bind(
      id,
      JSON.stringify(content),
      cleanNote(body.note) || "Imported",
      count,
      now,
    ),
  ]);
  return c.json({ id }, 201);
});

decks.get("/:id", async (c) => {
  const deck = await ownedDeck(c, c.req.param("id"));
  if (!deck) return c.json({ error: "not_found" }, 404);
  const [current, versions] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT content FROM deck_versions WHERE deck_id = ? AND version = ?").bind(deck.id, deck.version),
    c.env.DB.prepare("SELECT version, note, card_count, created_at FROM deck_versions WHERE deck_id = ? ORDER BY version DESC").bind(deck.id),
  ]);
  const content = JSON.parse((current!.results[0] as { content: string }).content) as DeckContent;
  return c.json<DeckDetail>({ ...toSummary(deck), content, versions: versions!.results as unknown as DeckVersionInfo[] });
});

decks.get("/:id/versions/:version{[0-9]+}", async (c) => {
  const deck = await ownedDeck(c, c.req.param("id"));
  if (!deck) return c.json({ error: "not_found" }, 404);
  const row = await c.env.DB.prepare("SELECT content, note, created_at FROM deck_versions WHERE deck_id = ? AND version = ?")
    .bind(deck.id, Number(c.req.param("version")))
    .first<{ content: string; note: string; created_at: string }>();
  if (!row) return c.json({ error: "not_found" }, 404);
  return c.json({ version: Number(c.req.param("version")), note: row.note, created_at: row.created_at, content: JSON.parse(row.content) });
});

/** PUT /api/decks/:id { name?, content?, color_identity?, note? }. A changed list creates a new version. */
decks.put("/:id", async (c) => {
  const deck = await ownedDeck(c, c.req.param("id"));
  if (!deck) return c.json({ error: "not_found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = body.name === undefined ? deck.name : cleanName(body.name);
  if (!name) return c.json({ error: "invalid_name" }, 400);
  const now = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [];
  let version = deck.version;

  if (body.content !== undefined) {
    if (!isDeckContent(body.content)) return c.json({ error: "invalid_deck" }, 400);
    const content = body.content as DeckContent;
    const json = JSON.stringify(content);
    const current = await c.env.DB.prepare("SELECT content FROM deck_versions WHERE deck_id = ? AND version = ?")
      .bind(deck.id, deck.version)
      .first<{ content: string }>();
    if (current?.content !== json) {
      version = deck.version + 1;
      const count = deckCardCount(content);
      stmts.push(
        c.env.DB.prepare("INSERT INTO deck_versions (deck_id, version, content, note, card_count, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(
          deck.id,
          version,
          json,
          cleanNote(body.note) || `Version ${version}`,
          count,
          now,
        ),
        c.env.DB.prepare(
          "UPDATE decks SET commander_ids = ?, commander_names = ?, color_identity = ?, card_count = ?, version = ? WHERE id = ?",
        ).bind(
          JSON.stringify(content.commanders.map((x) => x.oracle_id)),
          JSON.stringify(content.commanders.map((x) => x.name)),
          cleanIdentity(body.color_identity),
          count,
          version,
          deck.id,
        ),
      );
    }
  }
  stmts.push(c.env.DB.prepare("UPDATE decks SET name = ?, updated_at = ? WHERE id = ?").bind(name, now, deck.id));
  await c.env.DB.batch(stmts);
  return c.json({ id: deck.id, version });
});

decks.delete("/:id", async (c) => {
  const deck = await ownedDeck(c, c.req.param("id"));
  if (!deck) return c.json({ error: "not_found" }, 404);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM deck_versions WHERE deck_id = ?").bind(deck.id),
    c.env.DB.prepare("DELETE FROM decks WHERE id = ?").bind(deck.id),
  ]);
  return c.json({ ok: true });
});
