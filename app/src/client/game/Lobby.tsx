import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { DeckSummary, GameView } from "@cp/shared";
import { api } from "../api";
import { Button, Panel } from "../components/ui";

export function Lobby({ view, lobby }: { view: GameView; lobby: (op: { op: "selectDeck"; deckId: string } | { op: "ready"; ready: boolean } | { op: "start" } | { op: "leave" }) => void }) {
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    api.decks().then((r) => setDecks(r.decks)).catch(() => setDecks([]));
  }, []);
  const me = view.players.find((p) => p.id === view.me);
  const isHost = view.hostId === view.me;
  const link = `${location.origin}/g/${view.code}`;
  const allHaveDecks = view.players.length > 0 && view.players.every((p) => p.deckId);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{view.settings.name}</h1>
        <p className="mt-1 text-sm text-ink-400">
          {view.settings.maxPlayers} players max · Bracket {view.settings.bracket} · {view.settings.startingLife} life ·{" "}
          {view.settings.commanderDamage ? "commander damage on" : "commander damage off"}
        </p>
      </div>

      <Panel title="Invite your table">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-lg bg-ink-950 px-4 py-2 font-mono text-2xl tracking-[0.3em] text-gold-400">{view.code}</span>
          <Button
            onClick={() => {
              void navigator.clipboard.writeText(link);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? "Link copied" : "Copy invite link"}
          </Button>
        </div>
        <p className="mt-2 text-xs text-ink-400">Friends open the link (or enter the code on the home page) and sign in.</p>
      </Panel>

      <Panel title={`Seats (${view.players.length}/${view.settings.maxPlayers})`}>
        <ul className="divide-y divide-ink-800">
          {view.players.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${p.connected ? "bg-emerald-400" : "bg-ink-600"}`} />
                {p.name}
                {p.id === view.hostId && <span className="text-xs text-ink-400">(host)</span>}
              </span>
              <span className={p.deckName ? "text-ink-200" : "text-ink-400"}>
                {p.deckName ?? "Choosing a deck…"} {p.ready && <span className="text-emerald-300">✓ ready</span>}
              </span>
            </li>
          ))}
        </ul>
        {!me && <p className="mt-3 text-sm text-amber-300">The table is full or the game started; you're watching.</p>}
      </Panel>

      {me && (
        <Panel title="Your deck">
          {decks === null && <p className="text-sm text-ink-400">Loading decks…</p>}
          {decks?.length === 0 && (
            <p className="text-sm text-ink-400">
              You have no decks yet. <Link className="underline" to="/decks/import">Import one</Link>, then come back.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {decks?.map((d) => (
              <button
                key={d.id}
                onClick={() => lobby({ op: "selectDeck", deckId: d.id })}
                className={`rounded-lg border px-3 py-2 text-left text-sm transition ${me.deckId === d.id ? "border-gold-500 bg-gold-500/10" : "border-ink-700 hover:border-ink-600"}`}
              >
                <div className="font-medium">{d.name}</div>
                <div className={`text-xs ${d.card_count === 100 ? "text-ink-400" : "text-amber-300"}`}>
                  {d.commander_names.join(" & ") || "No commander"} · {d.card_count} cards
                </div>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => lobby({ op: "ready", ready: !me.ready })} disabled={!me.deckId}>
              {me.ready ? "Not ready" : "Ready"}
            </Button>
            {isHost && (
              <Button variant="primary" onClick={() => lobby({ op: "start" })} disabled={!allHaveDecks}>
                Start game
              </Button>
            )}
            {!isHost && (
              <Button variant="ghost" onClick={() => lobby({ op: "leave" })}>
                Leave seat
              </Button>
            )}
          </div>
          {isHost && !allHaveDecks && <p className="mt-2 text-xs text-ink-400">Everyone needs a deck before you can start.</p>}
        </Panel>
      )}
    </div>
  );
}
