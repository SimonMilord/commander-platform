import { createHash } from "node:crypto";
import { trimScryfallCard, toSearchEntry, type CardRecord, type Ruling, type SearchEntry } from "@cp/shared";

/** Layouts we do not store at all (art cards from Art Series boosters). */
const SKIP_LAYOUTS = new Set(["art_series"]);

export interface BuiltRecord {
  oracle_id: string;
  hash: string;
  json: string;
}

export interface BuildResult {
  records: BuiltRecord[];
  index: SearchEntry[];
}

export function hashOf(s: string): string {
  return createHash("sha256").update(s).digest("hex").slice(0, 24);
}

/** Turn Scryfall Oracle Cards + Rulings bulk arrays into D1 rows and the search index. */
export function buildRecords(rawCards: Record<string, unknown>[], rawRulings: Record<string, unknown>[]): BuildResult {
  const rulingsById = new Map<string, Ruling[]>();
  for (const r of rawRulings) {
    const id = typeof r.oracle_id === "string" ? r.oracle_id : null;
    if (!id) continue;
    const list = rulingsById.get(id) ?? [];
    list.push({
      oracle_id: id,
      source: String(r.source ?? ""),
      published_at: String(r.published_at ?? ""),
      comment: String(r.comment ?? ""),
    });
    rulingsById.set(id, list);
  }

  const records: BuiltRecord[] = [];
  const index: SearchEntry[] = [];
  const seen = new Set<string>();
  for (const raw of rawCards) {
    if (SKIP_LAYOUTS.has(String(raw.layout))) continue;
    const card = trimScryfallCard(raw);
    if (!card || seen.has(card.oracle_id)) continue;
    seen.add(card.oracle_id);
    const rulings = (rulingsById.get(card.oracle_id) ?? []).sort((a, b) => a.published_at.localeCompare(b.published_at));
    const record: CardRecord = { card, rulings };
    const json = JSON.stringify(record);
    records.push({ oracle_id: card.oracle_id, hash: hashOf(json), json });
    index.push(toSearchEntry(card, typeof raw.edhrec_rank === "number" ? raw.edhrec_rank : null));
  }
  index.sort((a, b) => a[1].localeCompare(b[1]));
  return { records, index };
}

/** Split the index into JSON array strings no longer than maxBytes each. */
export function chunkIndex(index: SearchEntry[], maxBytes: number): string[] {
  const chunks: string[] = [];
  let current: string[] = [];
  let size = 2;
  for (const entry of index) {
    const s = JSON.stringify(entry);
    if (current.length > 0 && size + s.length + 1 > maxBytes) {
      chunks.push(`[${current.join(",")}]`);
      current = [];
      size = 2;
    }
    current.push(s);
    size += s.length + 1;
  }
  if (current.length > 0) chunks.push(`[${current.join(",")}]`);
  return chunks;
}

export function sqlString(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

export interface SqlPlan {
  statements: string[];
  /** Estimated D1 rows written (one per inserted/updated/deleted row). */
  rowsWritten: number;
  cardsWritten: number;
  cardsDeleted: number;
  cardsPending: number;
  indexWritten: boolean;
}

/**
 * Build SQL that brings D1 in line with the new data, writing only changed cards.
 * D1 limits each SQL statement to 100 KB, so inserts are batched under maxStatementBytes.
 * If the changes would exceed maxRowsWritten (D1 free plan: 100,000 rows written/day),
 * the remaining cards are left for the next run and the search index is not switched over yet.
 */
export function planSql(opts: {
  built: BuildResult;
  existing: Map<string, string>;
  /** index_version currently in D1, if any: the index is not rewritten when unchanged. */
  existingIndexVersion?: string | null;
  maxRowsWritten: number;
  maxStatementBytes?: number;
  now: string;
}): SqlPlan {
  const maxBytes = opts.maxStatementBytes ?? 90_000;
  const statements: string[] = [];
  let rows = 0;

  const changed = opts.built.records.filter((r) => opts.existing.get(r.oracle_id) !== r.hash);
  const keep = new Set(opts.built.records.map((r) => r.oracle_id));
  const removed = [...opts.existing.keys()].filter((id) => !keep.has(id));

  const chunks = chunkIndex(opts.built.index, maxBytes - 200);
  const indexRows = chunks.length + 1 /* delete extra chunks */ + 4; /* meta rows */
  const budgetForCards = Math.max(0, opts.maxRowsWritten - indexRows - removed.length);
  const toWrite = changed.slice(0, budgetForCards);

  const head = "INSERT INTO cards (oracle_id, hash, data) VALUES ";
  const tail = " ON CONFLICT(oracle_id) DO UPDATE SET hash = excluded.hash, data = excluded.data;";
  let values: string[] = [];
  let size = head.length + tail.length;
  const flush = () => {
    if (values.length) statements.push(head + values.join(",") + tail);
    values = [];
    size = head.length + tail.length;
  };
  for (const r of toWrite) {
    const v = `(${sqlString(r.oracle_id)},${sqlString(r.hash)},${sqlString(r.json)})`;
    if (head.length + tail.length + v.length > maxBytes) {
      throw new Error(`Card ${r.oracle_id} is too large for one SQL statement (${v.length} bytes)`);
    }
    if (size + v.length + 1 > maxBytes) flush();
    values.push(v);
    size += v.length + 1;
  }
  flush();
  rows += toWrite.length;

  for (let i = 0; i < removed.length; i += 90) {
    statements.push(`DELETE FROM cards WHERE oracle_id IN (${removed.slice(i, i + 90).map(sqlString).join(",")});`);
  }
  rows += removed.length;

  const pending = changed.length - toWrite.length;
  const version = hashOf(chunks.join(""));
  const indexWritten = pending === 0 && version !== opts.existingIndexVersion;
  if (indexWritten) {
    chunks.forEach((chunk, i) => {
      statements.push(
        `INSERT INTO search_index (chunk, data) VALUES (${i}, ${sqlString(chunk)}) ON CONFLICT(chunk) DO UPDATE SET data = excluded.data;`,
      );
    });
    statements.push(`DELETE FROM search_index WHERE chunk >= ${chunks.length};`);
    const meta: Record<string, string> = {
      last_sync: opts.now,
      card_count: String(opts.built.records.length),
      index_chunks: String(chunks.length),
      index_version: version,
    };
    statements.push(
      `INSERT INTO meta (key, value) VALUES ${Object.entries(meta)
        .map(([k, v]) => `(${sqlString(k)},${sqlString(v)})`)
        .join(",")} ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
    );
    rows += indexRows;
  } else if (pending === 0 && (toWrite.length > 0 || removed.length > 0)) {
    statements.push(`INSERT INTO meta (key, value) VALUES ('last_sync', ${sqlString(opts.now)}) ON CONFLICT(key) DO UPDATE SET value = excluded.value;`);
    rows += 1;
  }

  return { statements, rowsWritten: rows, cardsWritten: toWrite.length, cardsDeleted: removed.length, cardsPending: pending, indexWritten };
}
