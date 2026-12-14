import { Link, useNavigate } from "react-router";
import { useEffect, useState } from "react";
import type { CardSyncStatus } from "@cp/shared";
import { useAuth } from "../auth";
import { api } from "../api";
import { Button } from "../components/ui";

const tiles = [
  { to: "/games/new", title: "New game", body: "Pick players, bracket and life totals, then invite your table." },
  { to: "/decks", title: "Decks", body: "Import from Moxfield, edit, and track changes between games." },
  { to: "/cards", title: "Card search", body: "Look up any card's Oracle text, faces and rulings." },
];

type MyGame = { code: string; name: string; status: string; created_at: string };

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<CardSyncStatus | null>(null);
  const [games, setGames] = useState<MyGame[]>([]);
  const [code, setCode] = useState("");
  useEffect(() => {
    api.cardStatus().then(setStatus).catch(() => setStatus(null));
    api.myGames().then((r) => setGames(r.games)).catch(() => setGames([]));
  }, []);
  const open = games.filter((g) => g.status !== "ended");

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

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section>
          <h2 className="text-sm font-medium uppercase tracking-wider text-ink-400">Join with a code</h2>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim().length === 6) navigate(`/g/${code.trim().toUpperCase()}`);
            }}
          >
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
              placeholder="ABC123"
              className="w-40 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono tracking-widest placeholder:text-ink-400 focus:border-gold-500 focus:outline-none"
            />
            <Button type="submit" disabled={code.trim().length !== 6}>
              Join
            </Button>
          </form>
        </section>
        {open.length > 0 && (
          <section>
            <h2 className="text-sm font-medium uppercase tracking-wider text-ink-400">Your games</h2>
            <ul className="mt-3 space-y-1">
              {open.map((g) => (
                <li key={g.code}>
                  <Link to={`/g/${g.code}`} className="flex justify-between rounded-lg px-3 py-2 text-sm hover:bg-ink-900">
                    <span>{g.name}</span>
                    <span className="text-ink-400">
                      {g.status === "lobby" ? "In lobby" : "Playing"} · {g.code}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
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
