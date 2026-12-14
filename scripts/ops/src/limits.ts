/**
 * Free-plan daily allowances this app depends on, and the share at which to warn (E10-1).
 * Sources (checked 2026-12-14): Workers and Durable Objects free plan 100,000 requests/day;
 * D1 free plan 5 million rows read and 100,000 rows written per day; all reset at 00:00 UTC.
 */
export const FREE_DAILY = {
  workerRequests: 100_000,
  durableObjectRequests: 100_000,
  d1RowsRead: 5_000_000,
  d1RowsWritten: 100_000,
} as const;

export type Metric = keyof typeof FREE_DAILY;

export const LABELS: Record<Metric, string> = {
  workerRequests: "Worker requests",
  durableObjectRequests: "Durable Object requests (WebSocket messages count 1 per 20)",
  d1RowsRead: "D1 rows read",
  d1RowsWritten: "D1 rows written",
};

export interface UsageRow {
  metric: Metric;
  used: number;
  limit: number;
  share: number;
  level: "ok" | "warn" | "over";
}

export function assess(used: Record<Metric, number>, warnAt = 0.8): UsageRow[] {
  return (Object.keys(FREE_DAILY) as Metric[]).map((metric) => {
    const limit = FREE_DAILY[metric];
    const share = used[metric] / limit;
    return { metric, used: used[metric], limit, share, level: share >= 1 ? "over" : share >= warnAt ? "warn" : "ok" };
  });
}

export function markdownTable(rows: UsageRow[], day: string): string {
  const icon = { ok: "OK", warn: "WARNING", over: "OVER LIMIT" } as const;
  const lines = [
    `### Cloudflare free-plan usage, ${day} (UTC)`,
    "",
    "| Resource | Used | Free per day | Share | State |",
    "|---|---:|---:|---:|---|",
    ...rows.map((r) => `| ${LABELS[r.metric]} | ${r.used.toLocaleString("en-US")} | ${r.limit.toLocaleString("en-US")} | ${(r.share * 100).toFixed(1)}% | ${icon[r.level]} |`),
  ];
  return lines.join("\n");
}
