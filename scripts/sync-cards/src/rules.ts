/**
 * Import the Magic Comprehensive Rules into D1.
 *
 *   npm run rules -w @cp/sync-cards -- --file ~/Downloads/MagicCompRules.txt --local
 *   npm run rules -w @cp/sync-cards -- --url <TXT link from https://magic.wizards.com/rules> --remote
 *
 * The TXT link changes with each rules update, so it is passed in rather than hard-coded.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseComprehensiveRules } from "@cp/shared";
import { hashOf, sqlString } from "./build.js";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, "../../../app");
const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/** Split an array into JSON chunks of at most maxBytes. */
export function chunkJson<T>(key: string, items: T[], maxBytes: number): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  let size = key.length + 8;
  for (const it of items) {
    const s = JSON.stringify(it);
    if (cur.length && size + s.length + 1 > maxBytes) {
      out.push(`{"${key}":[${cur.join(",")}]}`);
      cur = [];
      size = key.length + 8;
    }
    cur.push(s);
    size += s.length + 1;
  }
  if (cur.length) out.push(`{"${key}":[${cur.join(",")}]}`);
  return out;
}

export function rulesSql(text: string, now: string): { sql: string[]; rules: number; glossary: number; effective: string } {
  const doc = parseComprehensiveRules(text);
  if (doc.rules.length < 100) throw new Error(`Only ${doc.rules.length} rules found; is this the Comprehensive Rules TXT?`);
  const chunks = [
    ...chunkJson("rules", doc.rules, 80_000),
    ...chunkJson("glossary", doc.glossary, 80_000),
    JSON.stringify({ effective: doc.effective }),
  ];
  const sql = chunks.map(
    (c, i) => `INSERT INTO rules_chunks (chunk, data) VALUES (${i}, ${sqlString(c)}) ON CONFLICT(chunk) DO UPDATE SET data = excluded.data;`,
  );
  sql.push(`DELETE FROM rules_chunks WHERE chunk >= ${chunks.length};`);
  const meta = { rules_version: hashOf(chunks.join("")), rules_chunks: String(chunks.length), rules_effective: doc.effective, rules_imported: now };
  sql.push(
    `INSERT INTO meta (key, value) VALUES ${Object.entries(meta)
      .map(([k, v]) => `(${sqlString(k)},${sqlString(v)})`)
      .join(",")} ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
  );
  return { sql, rules: doc.rules.length, glossary: doc.glossary.length, effective: doc.effective };
}

async function main() {
  const file = arg("--file");
  const url = arg("--url");
  let text: string;
  if (file) text = readFileSync(resolve(process.cwd(), file), "utf8");
  else if (url) {
    const res = await fetch(url, { headers: { "User-Agent": "CommanderPlatform/0.1 (private friends app)" } });
    if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
    text = await res.text();
  } else throw new Error("Pass --file <path> or --url <link to the TXT>");
  const { sql, rules, glossary, effective } = rulesSql(text, new Date().toISOString());
  console.log(`Parsed ${rules} rules and ${glossary} glossary entries (effective ${effective || "unknown"}).`);
  const out = join(here, "../.cache/rules.sql");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, sql.join("\n"));
  if (process.argv.includes("--dry-run")) return console.log(`Dry run: ${out}`);
  execFileSync("npx", ["wrangler", "d1", "execute", "DB", process.argv.includes("--remote") ? "--remote" : "--local", "--yes", "--file", out], {
    cwd: appDir,
    stdio: "inherit",
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
