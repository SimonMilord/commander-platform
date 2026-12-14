import { describe, expect, it } from "vitest";
import { parseComprehensiveRules, searchRules } from "../src/index.js";

// Hand-written sample in the layout of the official TXT (table of contents, body, glossary, credits).
// Rule texts are shortened placeholders, not the official wording.
const SAMPLE = `﻿Magic: The Gathering Comprehensive Rules\r
\r
These rules are effective as of November 6, 2026.\r
\r
Contents\r
\r
1. Game Concepts\r
100. General\r
9. Casual Variants\r
903. Commander\r
Glossary\r
Credits\r
\r
1. Game Concepts\r
\r
100. General\r
\r
100.1. These Magic rules apply to any Magic game.\r
\r
100.1a A two-player game is a game that begins with only two players.\r
\r
Example: A sample example line.\r
\r
9. Casual Variants\r
\r
903. Commander\r
\r
903.4. Each Commander deck has a color identity.\r
\r
903.10a A player who has been dealt 21 or more combat damage by the same commander loses the game.\r
\r
Glossary\r
\r
Commander\r
A designated legendary creature card.\r
\r
Command Zone\r
A game area reserved for certain objects.\r
\r
Credits\r
\r
Lots of people.\r
`;

describe("parseComprehensiveRules", () => {
  const doc = parseComprehensiveRules(SAMPLE);

  it("reads the effective date, rules (not the contents list) and glossary", () => {
    expect(doc.effective).toBe("November 6, 2026");
    expect(doc.rules.map((r) => r[0])).toEqual(["1", "100", "100.1", "100.1a", "9", "903", "903.4", "903.10a"]);
    expect(doc.rules.find((r) => r[0] === "100.1a")![1]).toContain("Example:");
    expect(doc.glossary.map((g) => g[0])).toEqual(["Commander", "Command Zone"]);
  });

  it("searches by number and by words", () => {
    expect(searchRules(doc, "903").map((h) => h.id)).toEqual(["903", "903.4", "903.10a"]);
    expect(searchRules(doc, "903.10").map((h) => h.id)).toEqual(["903.10a"]);
    const hits = searchRules(doc, "commander damage");
    expect(hits.map((h) => h.id)).toContain("903.10a");
  });
});
