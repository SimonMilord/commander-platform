import { describe, expect, it } from "vitest";
import { chunkJson, rulesSql } from "../src/rules.js";

describe("chunkJson", () => {
  it("splits under the byte limit without losing items", () => {
    const items = Array.from({ length: 50 }, (_, i) => [`${i}`, "x".repeat(20)]);
    const chunks = chunkJson("rules", items, 200);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(200);
    expect(chunks.flatMap((c) => JSON.parse(c).rules)).toEqual(items);
  });
});

describe("rulesSql", () => {
  it("refuses text that isn't the rules", () => {
    expect(() => rulesSql("hello", "now")).toThrow(/Only 0 rules/);
  });
});
