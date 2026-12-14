import { useState } from "react";
import { useNavigate } from "react-router";
import { DEFAULT_SETTINGS, type GameSettings } from "@cp/shared";
import { api } from "../api";
import { Button, Panel } from "../components/ui";

const BRACKETS = [
  [1, "Exhibition"],
  [2, "Core"],
  [3, "Upgraded"],
  [4, "Optimized"],
  [5, "cEDH"],
] as const;

export function NewGamePage() {
  const navigate = useNavigate();
  const [s, setS] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof GameSettings>(k: K, v: GameSettings[K]) => setS((prev) => ({ ...prev, [k]: v }));

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const { code } = await api.createGame(s);
      navigate(`/g/${code}`);
    } catch {
      setError("Couldn't create the game. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-semibold">New game</h1>
      <Panel className="mt-6">
        <div className="space-y-6">
          <label className="block">
            <span className="text-sm text-ink-400">Game name</span>
            <input
              value={s.name}
              maxLength={60}
              onChange={(e) => set("name", e.target.value)}
              className="mt-1 w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 focus:border-gold-500 focus:outline-none"
            />
          </label>
          <fieldset>
            <legend className="text-sm text-ink-400">Players</legend>
            <div className="mt-2 flex gap-2">
              {[2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  onClick={() => set("maxPlayers", n)}
                  className={`h-10 w-10 rounded-lg border text-sm ${s.maxPlayers === n ? "border-gold-500 bg-gold-500/15 text-gold-400" : "border-ink-700 hover:border-ink-600"}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm text-ink-400">Bracket</legend>
            <div className="mt-2 grid grid-cols-5 gap-2">
              {BRACKETS.map(([n, label]) => (
                <button
                  key={n}
                  onClick={() => set("bracket", n)}
                  className={`rounded-lg border px-2 py-2 text-xs ${s.bracket === n ? "border-gold-500 bg-gold-500/15 text-gold-400" : "border-ink-700 hover:border-ink-600"}`}
                >
                  <div className="text-base font-semibold">{n}</div>
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ink-400">
              Brackets are Wizards' Commander power-level guide (still in beta).{" "}
              <a className="underline" href="https://magic.wizards.com/en/content/commander-format" target="_blank" rel="noreferrer">
                Details
              </a>
            </p>
          </fieldset>
          <label className="block">
            <span className="text-sm text-ink-400">Starting life</span>
            <input
              type="number"
              min={1}
              max={999}
              value={s.startingLife}
              onChange={(e) => set("startingLife", Math.max(1, Math.min(999, Number(e.target.value) || 40)))}
              className="mt-1 w-28 rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 focus:border-gold-500 focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={s.commanderDamage} onChange={(e) => set("commanderDamage", e.target.checked)} className="h-4 w-4 accent-[#c99a3a]" />
            <span className="text-sm">21 commander damage loses the game</span>
          </label>
        </div>
        {error && <p className="mt-4 text-sm text-red-300">{error}</p>}
        <Button variant="primary" className="mt-6 w-full" disabled={busy} onClick={create}>
          {busy ? "Creating…" : "Create game"}
        </Button>
      </Panel>
    </div>
  );
}
