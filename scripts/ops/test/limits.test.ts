import { describe, expect, it } from "vitest";
import { assess, markdownTable } from "../src/limits.js";

describe("usage limits", () => {
  const used = { workerRequests: 79_999, durableObjectRequests: 80_000, d1RowsRead: 5_000_000, d1RowsWritten: 10 };

  it("flags 80% as a warning and 100% as over", () => {
    const rows = assess(used);
    expect(rows.map((r) => [r.metric, r.level])).toEqual([
      ["workerRequests", "ok"],
      ["durableObjectRequests", "warn"],
      ["d1RowsRead", "over"],
      ["d1RowsWritten", "ok"],
    ]);
  });

  it("renders a markdown table with shares", () => {
    const md = markdownTable(assess(used), "2026-12-14");
    expect(md).toContain("| D1 rows read | 5,000,000 | 5,000,000 | 100.0% | OVER LIMIT |");
    expect(md).toContain("80.0% | WARNING");
  });
});
