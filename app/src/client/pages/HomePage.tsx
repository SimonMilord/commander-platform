import { Link } from "react-router";
import { useEffect, useState } from "react";
import type { CardSyncStatus } from "@cp/shared";
import { useAuth } from "../auth";
import { api } from "../api";

const tiles = [
  { to: "/decks", title: "Decks", body: "Import from Moxfield, edit, and track changes between games." },
  { to: "/games/new", title: "New game", body: "Pick players, bracket and life totals, then invite your table." },
  { to: "/cards", title: "Card search", body: "Look up any card's Oracle text, faces and rulings." },
];

export function HomePage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<CardSyncStatus | null>(null);
  useEffect(() => {
    api.cardStatus().then(setStatus).catch(() => setStatus(null));
  }, []);

  return (
    <div>
      <h1 className="text-2xl font-semibold">Welcome, {user?.name.split(" ")[0]}</h1>
      <p className="mt-1 text-ink-400">What are we playing tonight?</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="group rounded-xl border border-ink-800 bg-ink-900 p-5 transition hover:border-gold-500/60 hover:bg-ink-800"
          >
            <h2 className="font-medium text-ink-50 group-hover:text-gold-400">{t.title}</h2>
            <p className="mt-2 text-sm text-ink-400">{t.body}</p>
          </Link>
        ))}
      </div>
      {status && (
        <p className="mt-10 text-xs text-ink-400">
          {status.last_sync
            ? `Card database: ${status.cards.toLocaleString()} cards, synced ${new Date(status.last_sync).toLocaleDateString()}.`
            : "Card database not synced yet."}
        </p>
      )}
    </div>
  );
}
