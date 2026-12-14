import { useEffect, useMemo, useState } from "react";
import { searchRules, type GlossaryEntry, type RuleEntry, type RulesDoc } from "@cp/shared";
import { api } from "../api";
import { Panel } from "../components/ui";

let cached: Promise<RulesDoc | null> | null = null;
function loadRules(): Promise<RulesDoc | null> {
  cached ??= api.rulesStatus().then(async (s) => {
    if (!s.version || !s.chunks) return null;
    const parts = await Promise.all(Array.from({ length: s.chunks }, (_, i) => api.rulesChunk(i, s.version!)));
    const doc: RulesDoc = { effective: s.effective ?? "", rules: [], glossary: [] };
    for (const p of parts) {
      if (p.rules) doc.rules.push(...(p.rules as RuleEntry[]));
      if (p.glossary) doc.glossary.push(...(p.glossary as GlossaryEntry[]));
    }
    return doc;
  });
  cached.catch(() => (cached = null));
  return cached;
}

export function useRules() {
  const [doc, setDoc] = useState<RulesDoc | null | undefined>(undefined);
  useEffect(() => {
    loadRules().then(setDoc).catch(() => setDoc(null));
  }, []);
  return doc;
}

export function RulesPage() {
  const doc = useRules();
  const [q, setQ] = useState("903");
  const hits = useMemo(() => (doc ? searchRules(doc, q, 80) : []), [doc, q]);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold">Rules</h1>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rule number (e.g. 903.9) or words (e.g. commander tax)"
          className="mt-5 w-full rounded-lg border border-ink-700 bg-ink-900 px-4 py-3 placeholder:text-ink-400 focus:border-gold-500 focus:outline-none"
        />
        {doc === undefined && <p className="mt-4 text-sm text-ink-400">Loading rules…</p>}
        {doc === null && (
          <p className="mt-4 text-sm text-ink-400">
            The Comprehensive Rules haven't been imported yet. Download the TXT from{" "}
            <a className="underline" href="https://magic.wizards.com/rules" target="_blank" rel="noreferrer">
              magic.wizards.com/rules
            </a>{" "}
            and run <code className="rounded bg-ink-800 px-1">npm run rules -w @cp/sync-cards -- --file &lt;path&gt; --remote</code>.
          </p>
        )}
        {doc && (
          <>
            <p className="mt-2 text-xs text-ink-400">
              Magic: The Gathering Comprehensive Rules{doc.effective ? `, effective ${doc.effective}` : ""}. {hits.length} results.
            </p>
            <ol className="mt-4 space-y-3">
              {hits.map((h) => (
                <li key={`${h.kind}:${h.id}`} className="rounded-lg border border-ink-800 bg-ink-900 p-4 text-sm">
                  <button onClick={() => h.kind === "rule" && setQ(h.id)} className="font-mono text-gold-400 hover:underline">
                    {h.kind === "glossary" ? `Glossary: ${h.id}` : h.id}
                  </button>
                  <p className="mt-1 whitespace-pre-line text-ink-200">{h.text}</p>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
      <aside>
        <CommanderQuickReference />
      </aside>
    </div>
  );
}

/** E3-4. Summary of the official Commander rules; the links are the source of truth. */
export function CommanderQuickReference() {
  const items: [string, string][] = [
    ["Deck", "Exactly 100 cards including your commander; only one copy of each card except basic lands (CR 903.5)."],
    ["Commander", "A legendary creature (or a card that says it can be your commander). It starts in the command zone (CR 903.3, 903.6)."],
    ["Color identity", "Every card's color identity must be within your commander's (CR 903.4, 903.5c)."],
    ["Life", "Players start at 40 life (CR 903.7)."],
    ["Commander tax", "Casting your commander from the command zone costs {2} more for each previous time you cast it from there (CR 903.8)."],
    ["Zone changes", "If your commander would go to your graveyard, exile, hand or library, you may put it into the command zone (CR 903.9)."],
    ["Commander damage", "A player dealt 21 or more combat damage by the same commander loses the game (CR 903.10a)."],
    ["Mulligan", "In multiplayer, your first mulligan is free (CR 103.5c)."],
    ["Brackets", "1 Exhibition, 2 Core, 3 Upgraded, 4 Optimized, 5 cEDH. Game Changers: none in 1-2, up to three in 3, any in 4-5."],
  ];
  return (
    <Panel title="Commander quick reference">
      <dl className="space-y-3 text-sm">
        {items.map(([k, v]) => (
          <div key={k}>
            <dt className="font-medium text-ink-50">{k}</dt>
            <dd className="text-ink-200">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-ink-400">
        Summary for convenience. Check the official{" "}
        <a className="underline" href="https://magic.wizards.com/en/content/commander-format" target="_blank" rel="noreferrer">
          Commander format page
        </a>{" "}
        and{" "}
        <a className="underline" href="https://magic.wizards.com/en/banned-restricted-list" target="_blank" rel="noreferrer">
          banned list
        </a>
        .
      </p>
    </Panel>
  );
}
