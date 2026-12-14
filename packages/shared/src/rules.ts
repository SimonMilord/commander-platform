/**
 * Comprehensive Rules parsing and search (Epic 3). Wizards publishes the rules as a TXT file at
 * https://magic.wizards.com/rules; the import script parses it into numbered rules and glossary
 * entries, which the browser downloads once and searches locally.
 */
import { normalizeName } from "./cards.js";

/** [number, text] for rules, e.g. ["903.4", "..."], ["903", "Commander"] for section headings. */
export type RuleEntry = [string, string];
/** [term, definition] */
export type GlossaryEntry = [string, string];

export interface RulesDoc {
  effective: string;
  rules: RuleEntry[];
  glossary: GlossaryEntry[];
}

const CHAPTER = /^([1-9])\.\s+(.+)$/;
const SECTION = /^(\d{3})\.\s+(.+)$/;
const RULE = /^(\d{3}\.\d+[a-z]?)\.?\s+(.+)$/;

export function parseComprehensiveRules(raw: string): RulesDoc {
  const text = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const effective = /effective as of ([A-Za-z]+ \d{1,2}, \d{4})/i.exec(text)?.[1] ?? "";

  // Skip the table of contents: the body starts at the last "1. Game Concepts"-style chapter line
  // that is followed by a numbered rule.
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    if (CHAPTER.test(lines[i]!.trim()) && lines[i]!.trim().startsWith("1.")) {
      const next = lines.slice(i + 1, i + 6).find((l) => l.trim());
      if (next && SECTION.test(next.trim())) {
        const after = lines.slice(i + 2, i + 10).find((l) => RULE.test(l.trim()));
        if (after) start = i;
      }
    }
  }
  const glossaryAt = lines.findIndex((l, i) => i > start && l.trim() === "Glossary");
  const creditsAt = lines.findIndex((l, i) => i > glossaryAt && l.trim() === "Credits");
  const body = lines.slice(start, glossaryAt > 0 ? glossaryAt : undefined);

  const rules: RuleEntry[] = [];
  for (const rawLine of body) {
    const line = rawLine.trim();
    if (!line) continue;
    let m: RegExpExecArray | null;
    if ((m = RULE.exec(line))) rules.push([m[1]!, m[2]!]);
    else if ((m = SECTION.exec(line))) rules.push([m[1]!, m[2]!]);
    else if ((m = CHAPTER.exec(line))) rules.push([m[1]!, m[2]!]);
    else if (rules.length && /^Example:/i.test(line)) rules[rules.length - 1]![1] += `\n${line}`;
    else if (rules.length) rules[rules.length - 1]![1] += `\n${line}`;
  }

  const glossary: GlossaryEntry[] = [];
  if (glossaryAt > 0) {
    const g = lines.slice(glossaryAt + 1, creditsAt > 0 ? creditsAt : undefined);
    let term: string | null = null;
    let def: string[] = [];
    const flush = () => {
      if (term && def.length) glossary.push([term, def.join("\n")]);
      term = null;
      def = [];
    };
    for (const l of g) {
      const t = l.trim();
      if (!t) flush();
      else if (term === null) term = t;
      else def.push(t);
    }
    flush();
  }
  return { effective, rules, glossary };
}

export interface RuleHit {
  kind: "rule" | "glossary";
  id: string;
  text: string;
}

/** Search by rule number prefix ("903", "903.9") or by words in the text. */
export function searchRules(doc: RulesDoc, query: string, limit = 50): RuleHit[] {
  const q = query.trim();
  if (!q) return [];
  if (/^\d{1,3}(\.\d*[a-z]?)?$/.test(q)) {
    return doc.rules
      .filter(([n]) => {
        const base = q.replace(/\.$/, "");
        return n === base || n.startsWith(`${base}.`) || (n.startsWith(base) && /^[a-z]$/.test(n.slice(base.length)));
      })
      .slice(0, limit * 4)
      .map(([id, text]) => ({ kind: "rule" as const, id, text }));
  }
  const words = normalizeName(q).split(" ").filter(Boolean);
  const out: RuleHit[] = [];
  for (const [term, def] of doc.glossary) {
    const n = normalizeName(`${term} ${def}`);
    if (words.every((w) => n.includes(w))) out.push({ kind: "glossary", id: term, text: def });
  }
  out.sort((a, b) => Number(!normalizeName(a.id).startsWith(words[0]!)) - Number(!normalizeName(b.id).startsWith(words[0]!)));
  for (const [id, text] of doc.rules) {
    if (out.length >= limit) break;
    const n = normalizeName(text);
    if (words.every((w) => n.includes(w))) out.push({ kind: "rule", id, text });
  }
  return out.slice(0, limit);
}
