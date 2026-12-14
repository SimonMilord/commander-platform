import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Color, DeckSummary } from "@cp/shared";
import { api } from "../api";
import { useAuth } from "../auth";
import { deckStore } from "../deckStore";
import { useCards } from "../cardCache";
import { ColorIdentity } from "../components/ColorIdentity";

export function DecksPage() {
  const { user } = useAuth();
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!user) return;
    let live = true;
    // Show the device copy at once, then replace it with the server's list.
    deckStore.getList(user.id).then((cached) => live && cached && setDecks((cur) => cur ?? cached));
    api
      .decks()
      .then((r) => {
        if (!live) return;
        setDecks(r.decks);
        setOffline(false);
        void deckStore.putList(user.id, r.decks);
      })
      .catch(() => {
        if (!live) return;
        setOffline(true);
        deckStore.getList(user.id).then((cached) => {
          if (!live) return;
          if (cached) setDecks(cached);
          else setError(true);
        });
      });
    return () => {
      live = false;
    };
  }, [user]);
  const cards = useCards(decks?.flatMap((d) => d.commander_ids.slice(0, 1)) ?? []);

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Decks</h1>
        <Link to="/decks/import" className="rounded-lg bg-gold-500 px-3 py-2 text-sm font-medium text-ink-950 hover:bg-gold-400">
          Import deck
        </Link>
      </div>
      {error && <p className="mt-6 text-red-300">Couldn't load your decks.</p>}
      {offline && decks && (
        <p className="mt-4 rounded-lg border border-amber-800/60 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          Offline: showing the decks saved on this device.
        </p>
      )}
      {decks && decks.length === 0 && (
        <div className="mt-8 rounded-xl border border-dashed border-ink-700 p-10 text-center text-ink-400">
          No decks yet. Paste a list from Moxfield to get started.
        </div>
      )}
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {decks?.map((d) => {
          const art = d.commander_ids[0] ? cards.get(d.commander_ids[0])?.image_normal : undefined;
          return (
            <li key={d.id}>
              <Link
                to={`/decks/${d.id}`}
                className="group flex h-full gap-4 rounded-xl border border-ink-800 bg-ink-900 p-4 transition hover:border-gold-500/60"
              >
                <div className="w-20 shrink-0">
                  {art ? (
                    <img src={art} alt="" className="w-full rounded-[var(--radius-card)]" loading="lazy" />
                  ) : (
                    <div className="aspect-[488/680] w-full rounded-[var(--radius-card)] bg-ink-800" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="truncate font-medium group-hover:text-gold-400">{d.name}</h2>
                  <p className="mt-1 truncate text-sm text-ink-400">{d.commander_names.join(" & ") || "No commander"}</p>
                  <div className="mt-2">
                    <ColorIdentity colors={d.color_identity.split("") as Color[]} />
                  </div>
                  <p className={`mt-2 text-xs ${d.card_count === 100 ? "text-ink-400" : "text-amber-300"}`}>
                    {d.card_count} cards · v{d.version} · {new Date(d.updated_at).toLocaleDateString()}
                  </p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
