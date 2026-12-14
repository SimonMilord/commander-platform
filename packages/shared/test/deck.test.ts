import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  CardSearchIndex,
  copyLimit,
  deckStats,
  diffDecks,
  exportDeckText,
  parseDeckText,
  resolveDeckText,
  toSearchEntry,
  trimScryfallCard,
  typeGroup,
  validateDeck,
  type DeckContent,
} from "../src/index.js";

const fixture = JSON.parse(
  readFileSync(new URL("../../../scripts/sync-cards/test/fixtures/oracle-cards.json", import.meta.url), "utf8"),
) as Record<string, unknown>[];
const cards = fixture.map((r) => trimScryfallCard(r)!).filter((c) => c.layout !== "art_series");
// Add a basic land for singleton tests.
const forest = trimScryfallCard({
  id: "10000000-0000-4000-8000-0000000000f0",
  oracle_id: "a0000000-0000-4000-8000-0000000000f0",
  name: "Forest",
  layout: "normal",
  mana_cost: "",
  cmc: 0,
  type_line: "Basic Land — Forest",
  oracle_text: "({T}: Add {G}.)",
  color_identity: ["G"],
  legalities: { commander: "legal" },
})!;
const index = new CardSearchIndex([...cards, forest].map((c) => toSearchEntry(c, null)));
const id = (name: string) => index.findByName(name)!.oracle_id;

describe("parseDeckText", () => {
  it("reads quantities, set codes, foil marks and sections", () => {
    const lines = parseDeckText(`Commander
1 Atraxa, Praetors' Voice

Deck
1x Sol Ring (CMM) 400 *F*
Solemn Simulacrum
// Sideboard
1 Black Lotus
`);
    expect(lines.map((l) => [l.qty, l.name, l.section])).toEqual([
      [1, "Atraxa, Praetors' Voice", "commander"],
      [1, "Sol Ring", "main"],
      [1, "Solemn Simulacrum", "main"],
      [1, "Black Lotus", "ignored"],
    ]);
  });

  it("handles SIDEBOARD: labels and *CMDR* marks", () => {
    const lines = parseDeckText("1 Atraxa, Praetors' Voice *CMDR*\n1 Sol Ring\nSIDEBOARD:\n1 Black Lotus");
    expect(lines[0]!.commanderMark).toBe(true);
    expect(lines[2]!.section).toBe("ignored");
  });
});

describe("resolveDeckText", () => {
  it("matches names, front faces and split cards; reports unknowns", () => {
    const r = resolveDeckText("Commander\n1 Atraxa, Praetors' Voice\nDeck\n1 Delver of Secrets\n1 Fire/Ice\n1 Not A Card\n10 Forest", index);
    expect(r.content.commanders.map((c) => c.name)).toEqual(["Atraxa, Praetors' Voice"]);
    expect(r.content.cards.map((c) => c.name)).toEqual(["Delver of Secrets // Insectile Aberration", "Fire // Ice", "Forest"]);
    expect(r.unknown.map((u) => u.name)).toEqual(["Not A Card"]);
  });

  it("uses a lone legendary creature after a blank line as commander", () => {
    const r = resolveDeckText("1 Sol Ring\n1 Solemn Simulacrum\n\n1 Atraxa, Praetors' Voice", index);
    expect(r.content.commanders.map((c) => c.name)).toEqual(["Atraxa, Praetors' Voice"]);
  });

  it("does not guess a commander without the blank line", () => {
    const r = resolveDeckText("1 Sol Ring\n1 Atraxa, Praetors' Voice", index);
    expect(r.content.commanders).toEqual([]);
  });
});

describe("validateDeck", () => {
  const base = (): DeckContent => ({
    commanders: [{ oracle_id: id("Atraxa, Praetors' Voice"), name: "Atraxa", qty: 1 }],
    cards: [
      { oracle_id: id("Sol Ring"), name: "Sol Ring", qty: 1 },
      { oracle_id: id("Forest"), name: "Forest", qty: 98 },
    ],
  });

  it("accepts a legal 100-card deck with many basics", () => {
    expect(validateDeck(base(), index)).toEqual([]);
  });

  it("flags count, duplicates, banned cards and color identity", () => {
    const d = base();
    d.cards[0]!.qty = 2;
    d.cards.push({ oracle_id: id("Black Lotus"), name: "Black Lotus", qty: 1 });
    d.cards.push({ oracle_id: id("Fire // Ice"), name: "Fire // Ice", qty: 1 });
    const messages = validateDeck(d, index).map((i) => i.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringContaining("103 cards"),
        expect.stringContaining("Sol Ring: 2 copies"),
        "Black Lotus is not legal in Commander.",
        "Fire // Ice is outside the commander's color identity.",
      ]),
    );
  });

  it("requires a commander that can be one", () => {
    const d = base();
    d.commanders = [{ oracle_id: id("Sol Ring"), name: "Sol Ring", qty: 1 }];
    expect(validateDeck(d, index).map((i) => i.message)).toContain("Sol Ring can't be a commander (it isn't a legendary creature).");
  });
});

describe("copyLimit", () => {
  it("knows basics and any-number cards", () => {
    expect(copyLimit({ type_line: "Basic Land — Forest", oracle_text: "" })).toBe(0);
    expect(copyLimit({ type_line: "Creature — Rat", oracle_text: "A deck can have any number of cards named Relentless Rats." })).toBe(0);
    expect(copyLimit({ type_line: "Creature", oracle_text: "A deck can have up to seven cards named Seven Dwarves." })).toBe(7);
    expect(copyLimit({ type_line: "Artifact", oracle_text: "" })).toBe(1);
  });
});

describe("deckStats", () => {
  it("builds the curve from non-land cards and counts pips", () => {
    const s = deckStats(
      {
        commanders: [{ oracle_id: id("Atraxa, Praetors' Voice"), name: "A", qty: 1 }],
        cards: [
          { oracle_id: id("Sol Ring"), name: "S", qty: 1 },
          { oracle_id: id("Forest"), name: "F", qty: 10 },
        ],
      },
      index,
    );
    expect(s.curve).toEqual([0, 1, 0, 0, 1, 0, 0, 0]);
    expect(s.lands).toBe(10);
    expect(s.types.Creature).toBe(1);
    expect(s.pips).toEqual({ W: 1, U: 1, B: 1, R: 0, G: 1 });
    expect(s.averageManaValue).toBe(2.5);
  });

  it("groups types by priority", () => {
    expect(typeGroup("Artifact Creature — Golem")).toBe("Creature");
    expect(typeGroup("Artifact Land")).toBe("Land");
    expect(typeGroup("Instant // Instant")).toBe("Instant");
  });
});

describe("diffDecks and export", () => {
  it("lists added and removed cards", () => {
    const a: DeckContent = { commanders: [], cards: [{ oracle_id: "1", name: "A", qty: 1 }, { oracle_id: "2", name: "B", qty: 1 }] };
    const b: DeckContent = { commanders: [], cards: [{ oracle_id: "1", name: "A", qty: 2 }, { oracle_id: "3", name: "C", qty: 1 }] };
    expect(diffDecks(a, b)).toEqual([
      { oracle_id: "1", name: "A", before: 1, after: 2 },
      { oracle_id: "3", name: "C", before: 0, after: 1 },
      { oracle_id: "2", name: "B", before: 1, after: 0 },
    ]);
  });

  it("round-trips through text export", () => {
    const content: DeckContent = {
      commanders: [{ oracle_id: id("Atraxa, Praetors' Voice"), name: "Atraxa, Praetors' Voice", qty: 1 }],
      cards: [{ oracle_id: id("Sol Ring"), name: "Sol Ring", qty: 1 }],
    };
    expect(resolveDeckText(exportDeckText(content), index).content).toEqual(content);
  });
});
