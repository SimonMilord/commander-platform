/**
 * Daily usage check (E10-1). Reads today's (UTC) totals from Cloudflare's GraphQL Analytics API,
 * prints a table (also to the GitHub Actions job summary) and exits with code 1 when any
 * resource has used WARN_AT (default 80%) of its free daily allowance, so GitHub emails the
 * repository owner about the failed run.
 *
 * Needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_ANALYTICS_TOKEN (an API token with
 * Account > Account Analytics > Read). Usage: npm run usage -w @cp/ops [-- --day 2026-12-14]
 */
import { appendFileSync } from "node:fs";
import { assess, markdownTable, type Metric } from "./limits.js";

// Dataset and field names follow Cloudflare's GraphQL docs for Workers, Durable Objects and D1
// metrics. Not run against a real account yet: no Cloudflare account was connected when written.
const ENDPOINT = "https://api.cloudflare.com/client/v4/graphql";

const QUERY = `query Usage($account: string!, $day: Date, $start: string, $end: string) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: $start, datetime_leq: $end }) {
        sum { requests }
      }
      durableObjectsInvocationsAdaptiveGroups(limit: 10000, filter: { date_geq: $day, date_leq: $day }) {
        sum { requests }
      }
      d1AnalyticsAdaptiveGroups(limit: 10000, filter: { date_geq: $day, date_leq: $day }) {
        sum { rowsRead rowsWritten }
      }
    }
  }
}`;

interface Sum<T> {
  sum: T;
}
interface Account {
  workersInvocationsAdaptive: Sum<{ requests: number }>[];
  durableObjectsInvocationsAdaptiveGroups: Sum<{ requests: number }>[];
  d1AnalyticsAdaptiveGroups: Sum<{ rowsRead: number; rowsWritten: number }>[];
}

const total = <T>(rows: Sum<T>[], key: keyof T) => rows.reduce((n, r) => n + Number(r.sum[key] ?? 0), 0);

async function main() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_ANALYTICS_TOKEN;
  if (!account || !token) {
    console.log("CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_ANALYTICS_TOKEN not set; skipping (see docs/operations.md).");
    return;
  }
  const dayArg = process.argv.indexOf("--day");
  const day = dayArg > 0 ? process.argv[dayArg + 1]! : new Date().toISOString().slice(0, 10);
  const start = `${day}T00:00:00Z`;
  const end = `${day}T23:59:59Z`;
  const warnAt = Number(process.env.WARN_AT ?? 0.8);

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: QUERY, variables: { account, day, start, end } }),
  });
  const json = (await res.json()) as { data?: { viewer: { accounts: Account[] } }; errors?: { message: string }[] | null };
  if (!res.ok || json.errors?.length || !json.data) {
    throw new Error(`GraphQL request failed (${res.status}): ${json.errors?.map((e) => e.message).join("; ") ?? "no data"}`);
  }
  const a = json.data.viewer.accounts[0];
  if (!a) throw new Error("account not found: check CLOUDFLARE_ACCOUNT_ID and the token's account access");

  const used: Record<Metric, number> = {
    workerRequests: total(a.workersInvocationsAdaptive, "requests"),
    durableObjectRequests: total(a.durableObjectsInvocationsAdaptiveGroups, "requests"),
    d1RowsRead: total(a.d1AnalyticsAdaptiveGroups, "rowsRead"),
    d1RowsWritten: total(a.d1AnalyticsAdaptiveGroups, "rowsWritten"),
  };
  const rows = assess(used, warnAt);
  const table = markdownTable(rows, day);
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");

  const high = rows.filter((r) => r.level !== "ok");
  if (high.length) {
    console.error(`\n${high.length} resource(s) at or above ${Math.round(warnAt * 100)}% of the free daily allowance.`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
