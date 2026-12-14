import { useCallback, useEffect, useRef, useState } from "react";
import { applyPatch, type ClientMessage, type GameAction, type GameView, type ServerMessage } from "@cp/shared";

export type ConnState = "connecting" | "open" | "reconnecting" | "closed";

type LobbyOp = { op: "selectDeck"; deckId: string } | { op: "ready"; ready: boolean } | { op: "start" } | { op: "leave" };

/**
 * WebSocket connection to a game. Reconnects with backoff (E5-4/E6-5) and measures round trip
 * time. Tapping and life changes are applied locally right away (optimistic, E6-4); the next
 * server state replaces them.
 */
export function useGame(code: string) {
  const [view, setView] = useState<GameView | null>(null);
  const [conn, setConn] = useState<ConnState>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [rtt, setRtt] = useState<number | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const nextId = useRef(1);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    let attempt = 0;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      const proto = location.protocol === "https:" ? "wss" : "ws";
      const sock = new WebSocket(`${proto}://${location.host}/api/games/${code}/ws`);
      ws.current = sock;
      sock.onopen = () => {
        attempt = 0;
        setConn("open");
        const ping = () => sock.readyState === WebSocket.OPEN && sock.send(JSON.stringify({ type: "ping", at: performance.now() } satisfies ClientMessage));
        ping();
        pingTimer = setInterval(ping, 10_000);
      };
      sock.onmessage = (e) => {
        if (ws.current !== sock) return; // a replaced socket that hasn't finished closing
        const msg = JSON.parse(e.data as string) as ServerMessage;
        if (msg.type === "state") setView(msg.view);
        else if (msg.type === "patch") setView((v) => (v ? applyPatch(v, msg.patch) : v));
        else if (msg.type === "pong") setRtt(Math.round(performance.now() - msg.at));
        else if (msg.type === "error") {
          setError(msg.message);
          setTimeout(() => setError(null), 4000);
        }
      };
      sock.onclose = (e) => {
        clearInterval(pingTimer);
        if (closed.current) return;
        if (e.code === 1008 || e.code === 4404) {
          setConn("closed");
          return;
        }
        setConn("reconnecting");
        attempt++;
        retryTimer = setTimeout(connect, Math.min(10_000, 500 * 2 ** attempt));
      };
    };
    connect();
    return () => {
      closed.current = true;
      clearInterval(pingTimer);
      clearTimeout(retryTimer);
      ws.current?.close();
    };
  }, [code]);

  const sendRaw = useCallback((m: ClientMessage) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
    else setError("Not connected. Reconnecting…");
  }, []);

  const act = useCallback(
    (action: GameAction) => {
      setView((v) => (v ? optimistic(v, action) : v));
      sendRaw({ type: "action", id: nextId.current++, action });
    },
    [sendRaw],
  );

  const lobby = useCallback((op: LobbyOp) => sendRaw({ type: "lobby", id: nextId.current++, ...op } as ClientMessage), [sendRaw]);

  const undo = useCallback((op: "request" | "approve" | "decline") => sendRaw({ type: "undo", id: nextId.current++, op }), [sendRaw]);

  return { view, conn, error, rtt, act, lobby, undo };
}

function optimistic(v: GameView, a: GameAction): GameView {
  if (a.t === "tap") {
    const set = new Set(a.iids);
    return {
      ...v,
      players: v.players.map((p) => ({
        ...p,
        zones: { ...p.zones, battlefield: p.zones.battlefield.map((c) => (set.has(c.iid) ? { ...c, tapped: a.tapped } : c)) },
      })),
    };
  }
  if (a.t === "life") return { ...v, players: v.players.map((p) => (p.id === a.player ? { ...p, life: p.life + a.delta } : p)) };
  return v;
}
