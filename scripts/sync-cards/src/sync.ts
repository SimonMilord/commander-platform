/**
 * Sync Scryfall card data into D1.
 *
 *   npm run cards:sync:local              download bulk data, write to the local dev database
 *   npm run sync -w @cp/sync-cards -- --remote   write to the Cloudflare D1 database (needs CLOUDFLARE_API_TOKEN)
 *   npm run cards:seed:local              load the small test fixture instead of downloading
 *
 * Why a script and not a Worker cron: the Oracle Cards file is ~150 MB, while a Worker on the
 * free plan gets 10 ms of CPU and 128 MB of memory per invocation.
 * Scryfall rules followed: bulk files instead of API calls, a named User-Agent and Accept header,
 * at most one run per day (https://scryfall.com/docs/api, https://scryfall.com/docs/api/bulk-data).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRecords, planSql } from "./build.js";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, "../../../app");
const HEADERS = { "User-Agent": "CommanderPlatform/0.1 (private friends app)", Accept: "application/json" };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const remote = process.argv.includes("--remote");
const fixtureDir = arg("--fixture");
const dryRun = process.argv.includes("--dry-run");
const maxRowsWritten = Number(arg("--max-writes") ?? 80_000);

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

async function loadBulk(): Promise<{ cards: Record<string, unknown>[]; rulings: Record<string, unknown>[] }> {
  if (fixtureDir) {
    const dir = resolve(process.cwd(), fixtureDir);
    return {
      cards: JSON.parse(readFileSync(join(dir, "oracle-cards.json"), "utf8")),
      rulings: JSON.parse(readFileSync(join(dir, "rulings.json"), "utf8")),
    };
  }
  const list = await fetchJson<{ data: { type: string; download_uri: string; updated_at: string; size: number }[] }>(
    "https://api.scryfall.com/bulk-data",
  );
  const pick = (type: string) => {
    const item = list.data.find((d) => d.type === type);
    if (!item) throw new Error(`Bulk file "${type}" not found in Scryfall's bulk-data list`);
    console.log(`Downloading ${type} (updated ${item.updated_at}, ${(item.size / 1e6).toFixed(0)} MB)`);
    return item.download_uri;
  };
  const cardsUrl = pick("oracle_cards");
  const rulingsUrl = pick("rulings");
  const cards = await fetchJson<Record<string, unknown>[]>(cardsUrl);
  const rulings = await fetchJson<Record<string, unknown>[]>(rulingsUrl);
  return { cards, rulings };
}

function wrangler(args: string[]): string {
  return execFileSync("npx", ["wrangler", "d1", "execute", "DB", remote ? "--remote" : "--local", ...args], {
    cwd: appDir,
    encoding: "utf8",
    maxBuffer: 512 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  });
}

/** Current card hashes and index version in D1 (one full read of the small hash column). */
function existingState(): { hashes: Map<string, string>; indexVersion: string | null } {
  const out = wrangler([
    "--json",
    "--command",
    "SELECT oracle_id, hash FROM cards; SELECT value FROM meta WHERE key = 'index_version'",
  ]);
  const parsed = JSON.parse(out.slice(out.indexOf("["))) as { results: Record<string, string>[] }[];
  return {
    hashes: new Map((parsed[0]?.results ?? []).map((r) => [r.oracle_id!, r.hash!])),
    indexVersion: parsed[1]?.results[0]?.value ?? null,
  };
}

async function main() {
  const { cards, rulings } = await loadBulk();
  console.log(`Loaded ${cards.length} cards and ${rulings.length} rulings`);
  const built = buildRecords(cards, rulings);
  const existing = existingState();
  const plan = planSql({
    built,
    existing: existing.hashes,
    existingIndexVersion: existing.indexVersion,
    maxRowsWritten,
    now: new Date().toISOString(),
  });
  console.log(
    `Cards: ${built.records.length} total, ${plan.cardsWritten} to write, ${plan.cardsDeleted} to delete, ` +
      `${plan.cardsPending} left for the next run. Estimated rows written: ${plan.rowsWritten}.`,
  );
  if (plan.statements.length === 0) {
    console.log("Nothing to do.");
    return;
  }
  const file = join(here, "../.cache/sync.sql");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, plan.statements.join("\n"));
  if (dryRun) {
    console.log(`Dry run: SQL written to ${file}`);
    return;
  }
  wrangler(["--yes", "--file", file]);
  console.log(
    plan.cardsPending > 0
      ? "Search index not switched over yet: run again tomorrow (after 00:00 UTC) to finish."
      : plan.indexWritten
        ? "Search index updated."
        : "Search index unchanged.",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
