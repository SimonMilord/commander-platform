import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { deckCardCount, deckColorIdentity, resolveDeckText } from "@cp/shared";
import { api } from "../api";
import { useCardIndex } from "../cardIndex";
import { Button, Panel } from "../components/ui";

const EXAMPLE = `Commander
1 Atraxa, Praetors' Voice

Deck
1 Sol Ring
1 Command Tower
...`;

export function ImportDeckPage() {
  const idx = useCardIndex();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = useMemo(() => (idx.state === "ready" && text.trim() ? resolveDeckText(text, idx.index) : null), [idx, text]);

  async function save() {
    if (!result || idx.state !== "ready") return;
    setSaving(true);
    setError(null);
    try {
      const deckName = name.trim() || result.content.commanders[0]?.name || "New deck";
      const { id } = await api.createDeck({
        name: deckName,
        content: result.content,
        color_identity: deckColorIdentity(result.content, idx.index).join(""),
        note: "Imported",
      });
      navigate(`/decks/${id}`);
    } catch {
      setError("Couldn't save the deck. Please try again.");
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Import a deck</h1>
      <p className="mt-2 text-sm text-ink-400">
        In Moxfield, open your deck, choose <em>Export</em>, copy the text, and paste it here. Lines like
        "1 Sol Ring" or "1x Sol Ring (CMM) 400" work. Sideboard and maybeboard sections are skipped.
      </p>
      <div className="mt-6 space-y-4">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Deck name (optional)"
          maxLength={80}
          className="w-full rounded-lg border border-ink-700 bg-ink-900 px-4 py-2.5 placeholder:text-ink-400 focus:border-gold-500 focus:outline-none"
        />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={EXAMPLE}
          rows={16}
          className="w-full rounded-lg border border-ink-700 bg-ink-900 px-4 py-3 font-mono text-sm placeholder:text-ink-400 focus:border-gold-500 focus:outline-none"
        />
      </div>
      {idx.state === "loading" && <p className="mt-4 text-sm text-ink-400">Loading card database…</p>}
      {idx.state === "empty" && <p className="mt-4 text-sm text-amber-300">The card database is empty; sync it first (docs/setup.md).</p>}
      {result && (
        <Panel className="mt-6" title="Check">
          <ul className="space-y-1 text-sm">
            <li>
              Commander:{" "}
              {result.content.commanders.length ? (
                <span className="text-ink-50">{result.content.commanders.map((c) => c.name).join(" & ")}</span>
              ) : (
                <span className="text-amber-300">none found. You can pick one in the editor after importing.</span>
              )}
            </li>
            <li>
              Cards matched: <span className="text-ink-50">{deckCardCount(result.content)}</span>
            </li>
            {result.unknown.length > 0 && (
              <li className="text-amber-300">
                Not found ({result.unknown.length}): {result.unknown.map((u) => `${u.name} (line ${u.line})`).join(", ")}
              </li>
            )}
          </ul>
          {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
          <Button variant="primary" className="mt-5" onClick={save} disabled={saving || deckCardCount(result.content) === 0}>
            {saving ? "Saving…" : "Import deck"}
          </Button>
        </Panel>
      )}
    </div>
  );
}
