import type { CardInstance, GameSettings, GameState, LogEntry, PlayerState, StackItem, Step, ZoneName } from "./game.js";

/** A card as one player sees it. Hidden cards carry no oracle id or name. */
export interface CardView {
  iid: string;
  hidden: boolean;
  oracle_id: string;
  name: string;
  owner: string;
  controller: string;
  zone: ZoneName | "stack";
  tapped: boolean;
  faceDown: boolean;
  face: number;
  counters: Record<string, number>;
  token: boolean;
  commanderKey?: string;
  pt?: string;
}

export interface PlayerView {
  id: string;
  name: string;
  seat: number;
  deckId: string | null;
  deckName: string | null;
  ready: boolean;
  connected: boolean;
  life: number;
  poison: number;
  commanderDamage: Record<string, number>;
  commanderCasts: Record<string, number>;
  counters: Record<string, number>;
  conceded: boolean;
  mulligans: number;
  libraryCount: number;
  handCount: number;
  /** Visible cards by zone (hand only for its owner, unless revealed). */
  zones: Record<Exclude<ZoneName, "library">, CardView[]>;
  /** Top library cards this player is looking at (only in their own view). */
  peek: CardView[] | null;
}

export interface GameView {
  id: string;
  code: string;
  hostId: string;
  me: string | null;
  settings: GameSettings;
  status: GameState["status"];
  players: PlayerView[];
  stack: (StackItem & { card?: CardView })[];
  turn: { active: string; number: number; step: Step };
  log: LogEntry[];
  seq: number;
}

function canSee(c: CardInstance, viewer: string | null): boolean {
  if (c.revealedTo && viewer && c.revealedTo.includes(viewer)) return true;
  switch (c.zone) {
    case "library":
      return false;
    case "hand":
      return c.owner === viewer;
    case "battlefield":
      return !c.faceDown || c.controller === viewer;
    default:
      return true;
  }
}

export function cardView(c: CardInstance, viewer: string | null, forceVisible = false): CardView {
  const visible = forceVisible || canSee(c, viewer);
  return {
    iid: c.iid,
    hidden: !visible,
    oracle_id: visible ? c.oracle_id : "",
    name: visible ? c.name : c.faceDown ? "Face-down card" : "Card",
    owner: c.owner,
    controller: c.controller,
    zone: c.zone,
    tapped: c.tapped,
    faceDown: c.faceDown,
    face: c.face,
    counters: c.counters,
    token: c.token,
    commanderKey: visible ? c.commanderKey : undefined,
    pt: c.pt,
  };
}

function playerView(g: GameState, p: PlayerState, viewer: string | null): PlayerView {
  const zone = (z: Exclude<ZoneName, "library">) => p.zones[z].map((iid) => cardView(g.cards[iid]!, viewer));
  const peekN = p.id === viewer ? (p.peek === -1 ? p.zones.library.length : p.peek) : 0;
  return {
    id: p.id,
    name: p.name,
    seat: p.seat,
    deckId: p.deckId,
    deckName: p.deckName,
    ready: p.ready,
    connected: p.connected,
    life: p.life,
    poison: p.poison,
    commanderDamage: p.commanderDamage,
    commanderCasts: p.commanderCasts,
    counters: p.counters,
    conceded: p.conceded,
    mulligans: p.mulligans,
    libraryCount: p.zones.library.length,
    handCount: p.zones.hand.length,
    zones: {
      hand: zone("hand"),
      battlefield: zone("battlefield"),
      graveyard: zone("graveyard"),
      exile: zone("exile"),
      command: zone("command"),
    },
    peek: peekN > 0 ? p.zones.library.slice(0, peekN).map((iid) => cardView(g.cards[iid]!, viewer, true)) : null,
  };
}

/** Everything one player is allowed to know (CR 400.2: libraries and hands are hidden). */
export function viewFor(g: GameState, viewer: string | null): GameView {
  return {
    id: g.id,
    code: g.code,
    hostId: g.hostId,
    me: viewer,
    settings: g.settings,
    status: g.status,
    players: [...g.players].sort((a, b) => a.seat - b.seat).map((p) => playerView(g, p, viewer)),
    stack: g.stack.map((s) => ({ ...s, card: s.iid && g.cards[s.iid] ? cardView(g.cards[s.iid]!, viewer) : undefined })),
    turn: g.turn,
    log: g.log.slice(-150),
    seq: g.seq,
  };
}

// ---------------------------------------------------------------------------
// Wire protocol
// ---------------------------------------------------------------------------

export type ClientMessage =
  | { type: "action"; id: number; action: import("./game.js").GameAction }
  | { type: "lobby"; id: number; op: "selectDeck"; deckId: string }
  | { type: "lobby"; id: number; op: "ready"; ready: boolean }
  | { type: "lobby"; id: number; op: "start" }
  | { type: "lobby"; id: number; op: "leave" }
  | { type: "ping"; at: number };

export type ServerMessage =
  | { type: "state"; view: GameView; ack?: number }
  | { type: "error"; message: string; ack?: number }
  | { type: "pong"; at: number };

/** Loss conditions as seen from a view (life, poison, 21 commander damage). */
export function lossReasonsForView(v: GameView, p: PlayerView): string[] {
  const out: string[] = [];
  if (p.life <= 0) out.push("life at 0 or less");
  if (p.poison >= 10) out.push("10 poison counters");
  if (v.settings.commanderDamage && Object.values(p.commanderDamage).some((n) => n >= 21)) out.push("21 commander damage");
  return out;
}
