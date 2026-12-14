import { DurableObject } from "cloudflare:workers";
import {
  ActionError,
  applyAction,
  cleanSettings,
  isDeckContent,
  lossReasons,
  newGame,
  newPlayer,
  recordUndo,
  requestUndo,
  restoreSnapshot,
  startGame,
  UNDO_DEPTH,
  voteUndo,
  viewFor,
  type ClientMessage,
  type DeckContent,
  type GameSettings,
  type GameState,
  type ServerMessage,
  type ViewBaseline,
  baselineOf,
  diffView,
} from "@cp/shared";
import type { Env } from "./env.js";

// Extra slots so votes and reconnects between an action and its undo don't overwrite the snapshot.
const SLOTS = UNDO_DEPTH + 5;

interface Attachment {
  userId: string;
  name: string;
}

/** Crypto-backed uniform random number in [0, 1) for shuffles and dice (E6-3). */
function secureRandom(): number {
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  // 53 random bits.
  return (buf[0]! * 2 ** 21 + (buf[1]! >>> 11)) / 2 ** 53;
}

/**
 * One Durable Object per game: the authoritative table. Uses the WebSocket Hibernation API so an
 * idle game costs nothing; state is saved to the object's storage after every change.
 */
export class GameRoom extends DurableObject<Env> {
  private game: GameState | null = null;
  /** Last view sent on each socket. Lost when the object hibernates; then the next send is full. */
  private baselines = new WeakMap<WebSocket, ViewBaseline>();

  /**
   * State is saved into SLOTS rotating keys, one write per change: the free plan allows 100,000
   * rows written per day, and each put is a row. The older slots double as undo snapshots.
   */
  private async load(): Promise<GameState | null> {
    if (this.game) return this.game;
    const saved = await this.ctx.storage.get<GameState>(Array.from({ length: SLOTS }, (_, i) => `s:${i}`));
    let best: GameState | null = null;
    for (const g of saved.values()) if (!best || (g.version ?? 0) > (best.version ?? 0)) best = g;
    this.game = best;
    return best;
  }

  private async save(): Promise<void> {
    if (!this.game) return;
    this.game.version = (this.game.version ?? 0) + 1;
    await this.ctx.storage.put(`s:${this.game.version % SLOTS}`, this.game);
  }

  /** Called once by the Worker when the game is created. */
  async init(code: string, host: { id: string; name: string }, settings: GameSettings): Promise<void> {
    if (await this.load()) return;
    this.game = newGame({ id: this.ctx.id.toString(), code, host, settings: cleanSettings(settings) });
    this.game.version = 0;
    await this.save();
  }

  async exists(): Promise<boolean> {
    return (await this.load()) !== null;
  }

  async fetch(request: Request): Promise<Response> {
    const g = await this.load();
    if (!g) return new Response("Game not found", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const userId = request.headers.get("x-user-id");
    const name = decodeURIComponent(request.headers.get("x-user-name") ?? "Player");
    if (!userId) return new Response("Unauthorized", { status: 401 });

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server, [userId]);
    server.serializeAttachment({ userId, name } satisfies Attachment);

    let player = g.players.find((p) => p.id === userId);
    if (!player && g.status === "lobby" && g.players.length < g.settings.maxPlayers) {
      player = newPlayer(userId, name, g.players.length, g.settings.startingLife);
      g.players.push(player);
      await this.env.DB.prepare("INSERT OR IGNORE INTO game_players (user_id, code, joined_at) VALUES (?, ?, ?)")
        .bind(userId, g.code, new Date().toISOString())
        .run();
    }
    if (player) player.connected = true;
    await this.save();
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const g = await this.load();
    if (!g || typeof raw !== "string" || raw.length > 20_000) return;
    const { userId } = ws.deserializeAttachment() as Attachment;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }
    if (msg.type === "ping") {
      this.send(ws, { type: "pong", at: msg.at });
      return;
    }
    const ack = msg.id;
    try {
      if (msg.type === "action") {
        if (!g.players.some((p) => p.id === userId)) throw new ActionError("Spectators can't act");
        const before = g.players.map((p) => lossReasons(g, p).length);
        // Undo (E6-6): the saved version before this action is the snapshot. Chat isn't undoable.
        const undoId = g.version ?? 0;
        const seqBefore = g.seq;
        applyAction(g, userId, msg.action, secureRandom);
        if (msg.action.t !== "chat") {
          const who = g.players.find((p) => p.id === userId)?.name ?? "Someone";
          const did = g.log.filter((l) => l.seq > seqBefore && l.player === userId && l.text).map((l) => l.text).join("; ");
          recordUndo(g, { id: undoId, actor: userId, label: `${who} ${did || msg.action.t}` });
        }
        g.players.forEach((p, i) => {
          const reasons = lossReasons(g, p);
          if (reasons.length && !before[i]) {
            g.seq++;
            g.log.push({ seq: g.seq, at: Date.now(), player: null, text: `${p.name} should lose the game: ${reasons.join(", ")}` });
          }
        });
      } else if (msg.type === "lobby") {
        await this.lobby(g, userId, msg);
      } else if (msg.type === "undo") {
        await this.undo(g, userId, msg.op);
      }
      await this.save();
      this.broadcast(ws, ack);
    } catch (err) {
      const message = err instanceof ActionError ? err.message : "Something went wrong";
      if (!(err instanceof ActionError)) console.error(err);
      this.send(ws, { type: "error", message, ack });
    }
  }

  private async undo(g: GameState, userId: string, op: "request" | "approve" | "decline"): Promise<void> {
    if (!g.players.some((p) => p.id === userId)) throw new ActionError("Spectators can't undo");
    const ready = op === "request" ? requestUndo(g, userId) : voteUndo(g, userId, op === "approve") === "approved";
    if (!ready) return;
    const req = g.undoRequest!;
    const snap = await this.ctx.storage.get<GameState>(`s:${req.id % SLOTS}`);
    if (!snap || snap.version !== req.id) {
      g.undoRequest = null;
      throw new ActionError("That action can no longer be undone");
    }
    const byName = g.players.find((p) => p.id === req.by)?.name ?? "a player";
    this.game = restoreSnapshot(g, snap, req.id, byName);
  }

  private async lobby(g: GameState, userId: string, msg: Extract<ClientMessage, { type: "lobby" }>): Promise<void> {
    if (g.status !== "lobby") throw new ActionError("The game has already started");
    const player = g.players.find((p) => p.id === userId);
    if (!player) throw new ActionError("You're not seated in this game");
    switch (msg.op) {
      case "selectDeck": {
        const row = await this.env.DB.prepare(
          `SELECT d.name, v.content FROM decks d JOIN deck_versions v ON v.deck_id = d.id AND v.version = d.version
           WHERE d.id = ? AND d.owner_id = ?`,
        )
          .bind(msg.deckId, userId)
          .first<{ name: string; content: string }>();
        if (!row) throw new ActionError("Deck not found");
        const content = JSON.parse(row.content) as DeckContent;
        if (!isDeckContent(content)) throw new ActionError("Deck is damaged");
        await this.ctx.storage.put(`deck:${userId}`, content);
        player.deckId = msg.deckId;
        player.deckName = row.name;
        player.ready = false;
        return;
      }
      case "ready":
        if (!player.deckId) throw new ActionError("Choose a deck first");
        player.ready = !!msg.ready;
        return;
      case "leave":
        g.players = g.players.filter((p) => p.id !== userId);
        g.players.forEach((p, i) => (p.seat = i));
        return;
      case "start": {
        if (g.hostId !== userId) throw new ActionError("Only the host can start the game");
        const decks = [];
        for (const p of g.players) {
          const content = await this.ctx.storage.get<DeckContent>(`deck:${p.id}`);
          if (!content || !p.deckId) throw new ActionError(`${p.name} hasn't chosen a deck`);
          decks.push({ playerId: p.id, content });
        }
        startGame(g, decks, secureRandom);
        await this.env.DB.prepare("UPDATE games SET status = 'playing' WHERE code = ?").bind(g.code).run();
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.disconnected(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.disconnected(ws);
  }

  private async disconnected(ws: WebSocket): Promise<void> {
    const g = await this.load();
    if (!g) return;
    const { userId } = ws.deserializeAttachment() as Attachment;
    const stillOpen = this.ctx.getWebSockets(userId).some((s) => s !== ws && s.readyState === WebSocket.OPEN);
    const p = g.players.find((x) => x.id === userId);
    if (p && !stillOpen) {
      p.connected = false;
      await this.save();
      this.broadcast();
    }
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // socket already closed
    }
  }

  /**
   * Each socket gets its own player's view (hidden information stays on the server): a full state
   * the first time, then only what changed.
   */
  private broadcast(origin?: WebSocket, ack?: number) {
    const g = this.game;
    if (!g) return;
    const views = new Map<string, ReturnType<typeof viewFor>>();
    for (const ws of this.ctx.getWebSockets()) {
      const { userId } = ws.deserializeAttachment() as Attachment;
      const viewer = g.players.some((p) => p.id === userId) ? userId : null;
      const key = viewer ?? "";
      let view = views.get(key);
      if (!view) {
        view = viewFor(g, viewer);
        views.set(key, view);
      }
      const base = this.baselines.get(ws);
      const patch = base ? diffView(base, view) : null;
      const msg: ServerMessage = patch ? { type: "patch", patch } : { type: "state", view };
      if (ws === origin && ack !== undefined) msg.ack = ack;
      try {
        ws.send(JSON.stringify(msg));
        this.baselines.set(ws, baselineOf(view));
      } catch {
        // socket already closed
      }
    }
  }
}
