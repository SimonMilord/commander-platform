import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { cardImage, normalizeName, trimScryfallCard, canBeCommander, CardSearchIndex, toSearchEntry, type Card } from "../src/index.js";

const fixture = JSON.parse(
  readFileSync(new URL("../../../scripts/sync-cards/test/fixtures/oracle-cards.json", import.meta.url), "utf8"),
) as Record<string, unknown>[];
const raw = (name: string) => fixture.find((c) => c.name === name)!;

describe("normalizeName", () => {
  it("lowercases, strips accents and apostrophes", () => {
    expect(normalizeName("Atraxa, Praetors' Voice")).toBe("atraxa praetors voice");
    expect(normalizeName("Lim-Dûl the Necromancer")).toBe("lim dul the necromancer");
    expect(normalizeName("  Fire // Ice ")).toBe("fire // ice");
  });
});

describe("trimScryfallCard", () => {
  it("keeps gameplay fields and sorts colors WUBRG", () => {
    const c = trimScryfallCard(raw("Atraxa, Praetors' Voice"))!;
    expect(c.color_identity).toEqual(["W", "U", "B", "G"]);
    expect(c.commander_legality).toBe("legal");
    expect(c.power).toBe("4");
    expect(c.game_changer).toBeNull();
  });

  it("joins faces for double-faced cards without top-level text", () => {
    const c = trimScryfallCard(raw("Delver of Secrets // Insectile Aberration"))!;
    expect(c.card_faces).toHaveLength(2);
    expect(c.mana_cost).toBe("{U}");
    expect(c.oracle_text).toContain("transform Delver of Secrets");
    expect(c.oracle_text).toContain("Flying");
  });

  it("reads the game_changer flag when present", () => {
    expect(trimScryfallCard(raw("Sol Ring"))!.game_changer).toBe(true);
  });

  it("rejects objects without an oracle id", () => {
    expect(trimScryfallCard({ id: "x", name: "y" })).toBeNull();
  });
});

describe("cardImage", () => {
  it("falls back to the first face's image", () => {
    const card = { image_uris: null, card_faces: [{ image_uris: { normal: "front.jpg" } }] } as unknown as Card;
    expect(cardImage(card)).toBe("front.jpg");
  });
});

describe("canBeCommander", () => {
  it("accepts legendary creatures only", () => {
    expect(canBeCommander(trimScryfallCard(raw("Atraxa, Praetors' Voice"))!)).toBe(true);
    expect(canBeCommander(trimScryfallCard(raw("Sol Ring"))!)).toBe(false);
  });
});

describe("CardSearchIndex", () => {
  const cards = fixture.map((r) => trimScryfallCard(r)!).filter((c) => c.layout !== "art_series");
  const index = new CardSearchIndex(cards.map((c) => toSearchEntry(c, (raw(c.name).edhrec_rank as number) ?? null)));

  it("ranks prefix matches before substring matches, then by popularity", () => {
    const names = index.search("sol").map((h) => h.name);
    expect(names).toEqual(["Sol Ring", "Solemn Simulacrum"]);
  });

  it("matches every word anywhere in the name", () => {
    expect(index.search("voice atraxa").map((h) => h.name)).toEqual(["Atraxa, Praetors' Voice"]);
  });

  it("hides tokens by default and filters by legality and commander", () => {
    expect(index.search("soldier")).toEqual([]);
    expect(index.search("soldier", { deckCardsOnly: false })).toHaveLength(1);
    expect(index.search("lotus", { commanderLegal: true })).toEqual([]);
    expect(index.search("a", { commanders: true }).map((h) => h.name)).toEqual(["Atraxa, Praetors' Voice"]);
  });
});
