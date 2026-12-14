import { useParams } from "react-router";
import { useGame } from "../game/useGame";
import { Lobby } from "../game/Lobby";
import { Table } from "../game/Table";

export function GamePage() {
  const { code = "" } = useParams();
  const { view, conn, error, rtt, act, lobby, undo } = useGame(code.toUpperCase());

  return (
    <div className="relative">
      {conn !== "open" && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full border border-amber-700/60 bg-amber-950/90 px-4 py-1.5 text-sm text-amber-200">
          {conn === "connecting" ? "Connecting…" : conn === "reconnecting" ? "Connection lost. Reconnecting…" : "Game not found."}
        </div>
      )}
      {error && (
        <div role="alert" className="fixed left-1/2 top-28 z-50 -translate-x-1/2 rounded-full border border-red-800/60 bg-red-950/90 px-4 py-1.5 text-sm text-red-200">
          {error}
        </div>
      )}
      {!view ? (
        <p className="p-8 text-ink-400">Joining game {code}…</p>
      ) : view.status === "lobby" ? (
        <div className="px-4 py-8">
          <Lobby view={view} lobby={lobby} />
        </div>
      ) : (
        <Table view={view} act={act} rtt={rtt} undo={undo} />
      )}
    </div>
  );
}
