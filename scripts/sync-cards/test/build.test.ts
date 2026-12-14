import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildRecords, chunkIndex, planSql } from "../src/build.js";

const load = (f: string) => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8"));
const built = buildRecords(load("oracle-cards.json"), load("rulings.json"));
const now = "2026-12-14T00:00:00.000Z";

describe("buildRecords", () => {
  it("skips art series cards and attaches sorted rulings", () => {
    expect(built.records).toHaveLength(7);
    const delver = JSON.parse(built.records.find((r) => r.json.includes("Delver"))!.json);
    expect(delver.rulings.map((r: { published_at: string }) => r.published_at)).toEqual(["2019-01-01", "2021-01-01"]);
  });

  it("is deterministic", () => {
    const again = buildRecords(load("oracle-cards.json"), load("rulings.json"));
    expect(again.records.map((r) => r.hash)).toEqual(built.records.map((r) => r.hash));
  });
});

describe("chunkIndex", () => {
  it("keeps every chunk under the byte limit and loses no entries", () => {
    const chunks = chunkIndex(built.index, 300);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(300);
    expect(chunks.flatMap((c) => JSON.parse(c))).toEqual(built.index);
  });
});

describe("planSql", () => {
  it("writes everything on first sync", () => {
    const plan = planSql({ built, existing: new Map(), maxRowsWritten: 80_000, now });
    expect(plan.cardsWritten).toBe(7);
    expect(plan.indexWritten).toBe(true);
    expect(plan.statements.at(-1)).toContain("index_version");
  });

  it("writes only changed cards and deletes removed ones", () => {
    const existing = new Map(built.records.map((r) => [r.oracle_id, r.hash]));
    existing.set(built.records[0]!.oracle_id, "stale");
    existing.set("ffffffff-0000-4000-8000-000000000000", "gone");
    const plan = planSql({ built, existing, maxRowsWritten: 80_000, now });
    expect(plan.cardsWritten).toBe(1);
    expect(plan.cardsDeleted).toBe(1);
    expect(plan.statements.some((s) => s.startsWith("DELETE FROM cards"))).toBe(true);
  });

  it("skips the index and meta when nothing changed", () => {
    const first = planSql({ built, existing: new Map(), maxRowsWritten: 80_000, now });
    const version = /index_version','([0-9a-f]+)'/.exec(first.statements.at(-1)!)![1];
    const existing = new Map(built.records.map((r) => [r.oracle_id, r.hash]));
    const plan = planSql({ built, existing, existingIndexVersion: version, maxRowsWritten: 80_000, now });
    expect(plan.statements).toEqual([]);
    expect(plan.rowsWritten).toBe(0);
  });

  it("stops at the write budget and holds back the index", () => {
    const plan = planSql({ built, existing: new Map(), maxRowsWritten: 10, now });
    expect(plan.cardsWritten).toBeLessThan(7);
    expect(plan.cardsPending).toBe(7 - plan.cardsWritten);
    expect(plan.indexWritten).toBe(false);
    expect(plan.statements.join("")).not.toContain("search_index");
  });

  it("keeps statements under D1's 100 KB limit and escapes quotes", () => {
    const plan = planSql({ built, existing: new Map(), maxRowsWritten: 80_000, now, maxStatementBytes: 4_000 });
    for (const s of plan.statements) expect(s.length).toBeLessThanOrEqual(4_000);
    expect(plan.statements.join("")).toContain("Praetors'' Voice");
  });
});
