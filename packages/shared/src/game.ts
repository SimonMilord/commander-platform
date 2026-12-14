/**
 * Game state, actions and the authoritative reducer. Runs in the game's Durable Object;
 * the client only receives per-player views (see view.ts), so hidden information never leaves
 * the server. Rules references are to the Comprehensive Rules (CR).
 */
import type { DeckContent } from "./deck.js";

export type ZoneName = "library" | "hand" | "battlefield" | "graveyard" | "exile" | "command";
export const ZONES: readonly ZoneName[] = ["library", "hand", "battlefield", "graveyard", "exile", "command"];
/** Zones whose cards everyone can see (CR 400.2). The command zone is public too. */
export const PUBLIC_ZONES: readonly ZoneName[] = ["battlefield", "graveyard", "exile", "command"];

export const STEPS = [
  "untap",
  "upkeep",
  "draw",
  "main1",
  "begin_combat",
  "attackers",
  "blockers",
  "damage",
  "end_combat",
  "main2",
  "end",
  "cleanup",
] as const;
export type Step = (typeof STEPS)[number];
export const STEP_LABELS: Record<Step, string> = {
  untap: "Untap",
  upkeep: "Upkeep",
  draw: "Draw",
  main1: "Main 1",
  begin_combat: "Begin combat",
  attackers: "Attackers",
  blockers: "Blockers",
  damage: "Damage",
  end_combat: "End combat",
  main2: "Main 2",
  end: "End step",
  cleanup: "Cleanup",
};

export interface GameSettings {
  maxPlayers: number; // 2-6
  bracket: number; // 1-5, informational
  startingLife: number; // default 40 (CR 903.7)
  commanderDamage: boolean; // 21 damage from one commander loses (CR 903.10a)
  name: string;
}

export const DEFAULT_SETTINGS: GameSettings = { maxPlayers: 4, bracket: 3, startingLife: 40, commanderDamage: true, name: "Commander night" };

export function cleanSettings(v: Partial<GameSettings> | undefined): GameSettings {
  const n = (x: unknown, lo: number, hi: number, d: number) => (Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi ? (x as number) : d);
  return {
    maxPlayers: n(v?.maxPlayers, 2, 6, DEFAULT_SETTINGS.maxPlayers),
    bracket: n(v?.bracket, 1, 5, DEFAULT_SETTINGS.bracket),
    startingLife: n(v?.startingLife, 1, 999, DEFAULT_SETTINGS.startingLife),
    commanderDamage: typeof v?.commanderDamage === "boolean" ? v.commanderDamage : true,
    name: typeof v?.name === "string" && v.name.trim() ? v.name.trim().slice(0, 60) : DEFAULT_SETTINGS.name,
  };
}

export interface CardInstance {
  iid: string;
  /** Empty for custom tokens. */
  oracle_id: string;
  /** Display name (kept for tokens and logs). */
  name: string;
  owner: string;
  controller: string;
  zone: ZoneName | "stack";
  tapped: boolean;
  faceDown: boolean;
  /** Which face is up for double-faced cards. */
  face: number;
  counters: Record<string, number>;
  token: boolean;
  /** Stable key for commander damage and tax across zone changes (CR 903.10a). */
  commanderKey?: string;
  /** Custom token power/toughness. */
  pt?: string;
  /** Player ids a hidden card has been revealed to. */
  revealedTo?: string[];
}

export interface PlayerState {
  id: string;
  name: string;
  seat: number;
  deckId: string | null;
  deckName: string | null;
  ready: boolean;
  connected: boolean;
  life: number;
  poison: number;
  /** Damage taken from each commander, by commanderKey. */
  commanderDamage: Record<string, number>;
  /** Times each of this player's commanders was cast from the command zone (tax = 2 per cast, CR 903.8). */
  commanderCasts: Record<string, number>;
  counters: Record<string, number>;
  zones: Record<ZoneName, string[]>;
  conceded: boolean;
  mulligans: number;
  /** How many top library cards this player is looking at (0 = none, -1 = whole library). */
  peek: number;
}

export interface StackItem {
  id: string;
  controller: string;
  /** Card on the stack, if this is a spell. */
  iid?: string;
  /** Source permanent of an ability. */
  source?: string;
  text: string;
}

export type GameEvent =
  | { kind: "zone"; iid: string; oracle_id: string; from: ZoneName | "stack" | null; to: ZoneName | "stack"; player: string; controller: string }
  | { kind: "step"; step: Step; active: string; turn: number }
  | { kind: "attack"; iid: string; oracle_id: string; controller: string };

export interface LogEntry {
  seq: number;
  at: number;
  player: string | null;
  text: string;
  event?: GameEvent;
}

export interface GameState {
  id: string;
  code: string;
  hostId: string;
  settings: GameSettings;
  status: "lobby" | "playing" | "ended";
  players: PlayerState[];
  cards: Record<string, CardInstance>;
  stack: StackItem[];
  turn: { active: string; number: number; step: Step };
  log: LogEntry[];
  seq: number;
  nextId: number;
  /** Save counter; the server keeps the last few saved versions for undo. */
  version?: number;
  /** Most recent undoable actions, newest last (snapshots are stored by the server). */
  undo?: UndoEntry[];
  /** An undo waiting for the other players' consent (E6-6). */
  undoRequest?: UndoRequest | null;
}

export interface UndoEntry {
  /** Snapshot id: the log sequence number before the action. */
  id: number;
  actor: string;
  label: string;
}

export interface UndoRequest {
  id: number;
  by: string;
  label: string;
  approvals: string[];
}

export type GameAction =
  | { t: "move"; iid: string; to: ZoneName; pos?: "top" | "bottom"; toPlayer?: string; tapped?: boolean }
  | { t: "sacrifice"; iid: string }
  | { t: "exileGraveyard"; player: string }
  | { t: "exileTop"; n: number; faceDown?: boolean }
  | { t: "cast"; iid: string }
  | { t: "tap"; iids: string[]; tapped: boolean }
  | { t: "untapAll" }
  | { t: "flip"; iid: string }
  | { t: "faceDown"; iid: string; value: boolean }
  | { t: "counter"; iid: string; kind: string; delta: number }
  | { t: "draw"; n: number }
  | { t: "mill"; n: number }
  | { t: "shuffle" }
  | { t: "peek"; n: number }
  | { t: "reveal"; iid: string }
  | { t: "life"; player: string; delta: number }
  | { t: "poison"; player: string; delta: number }
  | { t: "cmdDamage"; player: string; key: string; delta: number }
  | { t: "playerCounter"; kind: string; delta: number }
  | { t: "token"; oracle_id: string; name: string; count: number; pt?: string }
  | { t: "copy"; iid: string }
  | { t: "nextStep" }
  | { t: "setStep"; step: Step }
  | { t: "passTurn" }
  | { t: "stackPush"; text: string; source?: string }
  | { t: "stackResolve"; id: string; to?: ZoneName }
  | { t: "stackRemove"; id: string }
  | { t: "mulligan" }
  | { t: "roll"; sides: number }
  | { t: "coin" }
  | { t: "concede" }
  | { t: "chat"; text: string };

export class ActionError extends Error {}

/** Random source: the server passes crypto-backed randomness. */
export type Rng = () => number;

export function emptyZones(): Record<ZoneName, string[]> {
  return { library: [], hand: [], battlefield: [], graveyard: [], exile: [], command: [] };
}

export function newGame(opts: { id: string; code: string; host: { id: string; name: string }; settings: GameSettings }): GameState {
  const g: GameState = {
    id: opts.id,
    code: opts.code,
    hostId: opts.host.id,
    settings: opts.settings,
    status: "lobby",
    players: [],
    cards: {},
    stack: [],
    turn: { active: opts.host.id, number: 0, step: "untap" },
    log: [],
    seq: 0,
    nextId: 1,
  };
  return g;
}

export function newPlayer(id: string, name: string, seat: number, life: number): PlayerState {
  return {
    id,
    name,
    seat,
    deckId: null,
    deckName: null,
    ready: false,
    connected: true,
    life,
    poison: 0,
    commanderDamage: {},
    commanderCasts: {},
    counters: {},
    zones: emptyZones(),
    conceded: false,
    mulligans: 0,
    peek: 0,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function getPlayer(g: GameState, id: string): PlayerState {
  const p = g.players.find((x) => x.id === id);
  if (!p) throw new ActionError("Unknown player");
  return p;
}

function newIid(g: GameState): string {
  return `c${g.nextId++}`;
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function log(g: GameState, player: string | null, text: string, event?: GameEvent) {
  g.seq++;
  g.log.push({ seq: g.seq, at: Date.now(), player, text, event });
  if (g.log.length > 300) g.log.splice(0, g.log.length - 300);
}

function nameOf(g: GameState, iid: string, viewerSafe = true): string {
  const c = g.cards[iid];
  if (!c) return "a card";
  if (viewerSafe && (c.faceDown || c.zone === "library" || c.zone === "hand")) return "a card";
  return c.name;
}

function zoneOf(g: GameState, c: CardInstance): string[] {
  if (c.zone === "stack") return [];
  return getPlayer(g, zoneOwner(c)).zones[c.zone];
}

/** Battlefield cards live in the controller's zone; all other zones are the owner's (CR 400.3). */
function zoneOwner(c: CardInstance): string {
  return c.zone === "battlefield" ? c.controller : c.owner;
}

function removeFromZone(g: GameState, c: CardInstance) {
  if (c.zone === "stack") {
    g.stack = g.stack.filter((s) => s.iid !== c.iid);
    return;
  }
  const z = zoneOf(g, c);
  const i = z.indexOf(c.iid);
  if (i >= 0) z.splice(i, 1);
}

/**
 * Move a card. It becomes a new object with a new id (CR 400.7), which also stops anyone
 * tracking a card through a hidden zone. Tokens that leave the battlefield cease to exist (CR 111.7).
 */
export function moveCard(
  g: GameState,
  iid: string,
  to: ZoneName | "stack",
  actor: string,
  opts: { pos?: "top" | "bottom"; toPlayer?: string; silent?: boolean; tapped?: boolean; verb?: string } = {},
): string | null {
  const c = g.cards[iid];
  if (!c) throw new ActionError("Card not found");
  const from = c.zone;
  const shownName = PUBLIC_ZONES.includes(to as ZoneName) || to === "stack" || PUBLIC_ZONES.includes(from as ZoneName) ? c.name : "a card";
  removeFromZone(g, c);
  delete g.cards[iid];
  if (c.token && from === "battlefield" && to !== "battlefield") {
    // Tokens cease to exist (CR 111.7), but a token going to the graveyard still "dies", so the
    // zone event is kept for trigger reminders (Blood Artist and friends).
    if (!opts.silent)
      log(g, actor, opts.verb ? `${opts.verb} ${c.name} token` : `${c.name} token left the battlefield`, {
        kind: "zone",
        iid: c.iid,
        oracle_id: c.oracle_id,
        from,
        to,
        player: actor,
        controller: c.controller,
      });
    return null;
  }
  const n: CardInstance = {
    ...c,
    iid: newIid(g),
    zone: to,
    tapped: false,
    faceDown: to === "battlefield" ? c.faceDown && from === "battlefield" : false,
    face: to === "battlefield" && from === "battlefield" ? c.face : 0,
    counters: to === "battlefield" && from === "battlefield" ? c.counters : {},
    revealedTo: undefined,
    controller: to === "battlefield" ? (opts.toPlayer ?? (from === "battlefield" ? c.controller : actor)) : to === "stack" ? actor : c.owner,
  };
  if (from === "battlefield" && to === "battlefield") {
    n.tapped = c.tapped;
  }
  // "Put it onto the battlefield tapped" (fetch lands, many tutors and ramp spells).
  if (to === "battlefield" && opts.tapped) n.tapped = true;
  g.cards[n.iid] = n;
  if (to !== "stack") {
    const z = getPlayer(g, to === "battlefield" ? n.controller : n.owner).zones[to];
    // Library index 0 is the top.
    if (to === "library" && opts.pos !== "bottom") z.unshift(n.iid);
    else z.push(n.iid);
  }
  if (!opts.silent) {
    const where = to === "library" ? `library (${opts.pos === "bottom" ? "bottom" : "top"})` : to === "battlefield" && n.tapped && from !== "battlefield" ? "battlefield (tapped)" : to;
    log(g, actor, opts.verb ? `${opts.verb} ${shownName}` : `moved ${shownName} from ${from} to ${where}`, {
      kind: "zone",
      iid: n.iid,
      oracle_id: PUBLIC_ZONES.includes(to as ZoneName) || to === "stack" ? n.oracle_id : "",
      from,
      to,
      player: actor,
      controller: n.controller,
    });
  }
  return n.iid;
}

function drawCards(g: GameState, p: PlayerState, n: number, actor: string) {
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    const top = p.zones.library[0];
    if (!top) break;
    moveCard(g, top, "hand", actor, { silent: true });
    drawn++;
  }
  log(g, actor, drawn === 1 ? "drew a card" : `drew ${drawn} cards`);
  if (drawn < n) log(g, actor, "tried to draw from an empty library (CR 704.5b)");
}

function canControl(g: GameState, c: CardInstance, actor: string): boolean {
  if (c.zone === "battlefield" || c.zone === "stack") return c.controller === actor;
  return c.owner === actor;
}

function alivePlayers(g: GameState): PlayerState[] {
  return [...g.players].sort((a, b) => a.seat - b.seat).filter((p) => !p.conceded);
}

// ---------------------------------------------------------------------------
// Game start
// ---------------------------------------------------------------------------

export interface LoadedDeck {
  playerId: string;
  content: DeckContent;
}

/** Seats players randomly, loads decks, shuffles, deals seven (CR 103). */
export function startGame(g: GameState, decks: LoadedDeck[], rng: Rng): void {
  if (g.status !== "lobby") throw new ActionError("Game already started");
  if (g.players.length < 1) throw new ActionError("No players");
  const order = shuffle([...g.players], rng);
  order.forEach((p, i) => (p.seat = i));
  for (const p of g.players) {
    const deck = decks.find((d) => d.playerId === p.id);
    if (!deck) throw new ActionError(`${p.name} has not chosen a deck`);
    p.zones = emptyZones();
    p.life = g.settings.startingLife;
    for (const cmd of deck.content.commanders) {
      const iid = newIid(g);
      const key = `${p.id}:${cmd.oracle_id}`;
      g.cards[iid] = baseCard(iid, cmd.oracle_id, cmd.name, p.id, "command", key);
      p.zones.command.push(iid);
      p.commanderCasts[key] = 0;
    }
    for (const card of deck.content.cards) {
      for (let i = 0; i < card.qty; i++) {
        const iid = newIid(g);
        g.cards[iid] = baseCard(iid, card.oracle_id, card.name, p.id, "library");
        p.zones.library.push(iid);
      }
    }
    shuffle(p.zones.library, rng);
  }
  g.status = "playing";
  const first = order[0]!;
  g.turn = { active: first.id, number: 1, step: "main1" };
  log(g, null, `Game started. Seating: ${order.map((p) => p.name).join(", ")}. ${first.name} goes first.`);
  for (const p of order) drawCards(g, p, 7, p.id);
}

function baseCard(iid: string, oracle_id: string, name: string, owner: string, zone: ZoneName, commanderKey?: string): CardInstance {
  return { iid, oracle_id, name, owner, controller: owner, zone, tapped: false, faceDown: false, face: 0, counters: {}, token: false, commanderKey };
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

export function applyAction(g: GameState, actor: string, a: GameAction, rng: Rng): void {
  if (g.status !== "playing") throw new ActionError("The game is not running");
  const me = getPlayer(g, actor);
  const card = (iid: string) => {
    const c = g.cards[iid];
    if (!c) throw new ActionError("Card not found");
    return c;
  };
  const mine = (iid: string) => {
    const c = card(iid);
    if (!canControl(g, c, actor)) throw new ActionError("You don't control that card");
    return c;
  };
  const clampInt = (n: number, lo: number, hi: number) => {
    if (!Number.isInteger(n) || n < lo || n > hi) throw new ActionError("Bad number");
    return n;
  };

  switch (a.t) {
    case "move": {
      if (!ZONES.includes(a.to)) throw new ActionError("Bad zone");
      const c = card(a.iid);
      let toPlayer = a.toPlayer && g.players.some((p) => p.id === a.toPlayer) ? a.toPlayer : undefined;
      if (!canControl(g, c, actor)) {
        // Another player's graveyard or exile is public: anyone may reanimate a card from it onto
        // their own battlefield (Reanimate, Animate Dead) or exile it (graveyard hate).
        const publicPile = c.zone === "graveyard" || c.zone === "exile";
        if (!publicPile || (a.to !== "battlefield" && a.to !== "exile")) throw new ActionError("You don't control that card");
        if (a.to === "battlefield") toPlayer = actor;
      }
      moveCard(g, c.iid, a.to, actor, { pos: a.pos, toPlayer, tapped: a.to === "battlefield" && !!a.tapped });
      return;
    }
    case "exileTop": {
      // Impulse draw, cascade, "exile the top card, you may play it this turn".
      const n = clampInt(a.n, 1, 30);
      const names: string[] = [];
      for (let i = 0; i < n && me.zones.library[0]; i++) {
        const iid = moveCard(g, me.zones.library[0], "exile", actor, { silent: true })!;
        if (a.faceDown) g.cards[iid]!.faceDown = true;
        names.push(g.cards[iid]!.name);
      }
      log(g, actor, a.faceDown ? `exiled the top ${names.length} card${names.length === 1 ? "" : "s"} of their library face down` : `exiled from the top of their library: ${names.join(", ")}`);
      return;
    }
    case "exileGraveyard": {
      // Bojuka Bog, Relic of Progenitus: exile a whole graveyard (anyone may target anyone's).
      const target = getPlayer(g, a.player);
      const ids = [...target.zones.graveyard];
      for (const iid of ids) moveCard(g, iid, "exile", actor, { silent: true });
      log(g, actor, `exiled ${target.id === actor ? "their" : `${target.name}'s`} graveyard (${ids.length} card${ids.length === 1 ? "" : "s"})`);
      return;
    }
    case "sacrifice": {
      // Same as moving to the graveyard, but logged as a sacrifice; the zone event still fires
      // "dies" trigger reminders for creatures.
      const c = mine(a.iid);
      if (c.zone !== "battlefield") throw new ActionError("Only permanents can be sacrificed");
      moveCard(g, c.iid, "graveyard", actor, { verb: "sacrificed" });
      return;
    }
    case "cast": {
      // Cast a spell: put it on the stack. From the command zone, count it for commander tax (CR 903.8).
      const c = mine(a.iid);
      if (c.zone !== "hand" && c.zone !== "command" && c.zone !== "graveyard" && c.zone !== "exile") throw new ActionError("Can't cast from there");
      const fromCommand = c.zone === "command" && c.commanderKey;
      const taxBefore = fromCommand ? 2 * (me.commanderCasts[c.commanderKey!] ?? 0) : 0;
      const iid = moveCard(g, c.iid, "stack", actor, { silent: true })!;
      g.stack.push({ id: `s${g.nextId++}`, controller: actor, iid, text: `Cast ${c.name}${taxBefore ? ` (commander tax +${taxBefore})` : ""}` });
      if (fromCommand) me.commanderCasts[c.commanderKey!] = (me.commanderCasts[c.commanderKey!] ?? 0) + 1;
      log(g, actor, `cast ${c.name}${taxBefore ? ` (commander tax {${taxBefore}})` : ""}`, {
        kind: "zone",
        iid,
        oracle_id: c.oracle_id,
        from: c.zone,
        to: "stack",
        player: actor,
        controller: actor,
      });
      return;
    }
    case "tap": {
      if (!Array.isArray(a.iids) || a.iids.length > 200) throw new ActionError("Bad cards");
      const cs = a.iids.map(mine).filter((c) => c.zone === "battlefield" && c.tapped !== a.tapped);
      for (const c of cs) c.tapped = !!a.tapped;
      if (cs.length) {
        log(g, actor, `${a.tapped ? "tapped" : "untapped"} ${cs.length === 1 ? nameOf(g, cs[0]!.iid) : `${cs.length} permanents`}`);
        // Tapping creatures during the declare attackers step on your turn is read as attacking.
        if (a.tapped && g.turn.step === "attackers" && g.turn.active === actor) {
          for (const c of cs) log(g, actor, `${nameOf(g, c.iid)} attacks`, { kind: "attack", iid: c.iid, oracle_id: c.oracle_id, controller: actor });
        }
      }
      return;
    }
    case "untapAll": {
      let n = 0;
      for (const iid of me.zones.battlefield) {
        const c = g.cards[iid]!;
        if (c.tapped) {
          c.tapped = false;
          n++;
        }
      }
      log(g, actor, `untapped ${n} permanents`);
      return;
    }
    case "flip": {
      const c = mine(a.iid);
      c.face = c.face ? 0 : 1;
      log(g, actor, `turned ${nameOf(g, c.iid)} to its ${c.face ? "back" : "front"} face`);
      return;
    }
    case "faceDown": {
      const c = mine(a.iid);
      if (c.zone !== "battlefield") throw new ActionError("Only permanents can be face down");
      c.faceDown = !!a.value;
      log(g, actor, a.value ? "turned a permanent face down" : `turned ${c.name} face up`);
      return;
    }
    case "counter": {
      const c = mine(a.iid);
      const kind = String(a.kind).slice(0, 24);
      const v = (c.counters[kind] ?? 0) + clampInt(a.delta, -100, 100);
      if (v <= 0) delete c.counters[kind];
      else c.counters[kind] = v;
      log(g, actor, `${a.delta > 0 ? "put" : "removed"} ${Math.abs(a.delta)} ${kind} counter${Math.abs(a.delta) === 1 ? "" : "s"} ${a.delta > 0 ? "on" : "from"} ${nameOf(g, c.iid)}`);
      return;
    }
    case "draw":
      drawCards(g, me, clampInt(a.n, 1, 30), actor);
      return;
    case "mill": {
      const n = clampInt(a.n, 1, 100);
      const names: string[] = [];
      for (let i = 0; i < n && me.zones.library[0]; i++) {
        const c = g.cards[me.zones.library[0]]!;
        names.push(c.name);
        moveCard(g, c.iid, "graveyard", actor, { silent: true });
      }
      log(g, actor, `milled ${names.length}: ${names.join(", ")}`);
      return;
    }
    case "shuffle": {
      // New ids for every library card so nobody can follow a card through the shuffle.
      const ids = me.zones.library.map((iid) => {
        const c = g.cards[iid]!;
        delete g.cards[iid];
        const n = { ...c, iid: newIid(g), revealedTo: undefined };
        g.cards[n.iid] = n;
        return n.iid;
      });
      me.zones.library = shuffle(ids, rng);
      me.peek = 0;
      log(g, actor, "shuffled their library");
      return;
    }
    case "peek": {
      me.peek = a.n === -1 ? -1 : clampInt(a.n, 0, 100);
      if (a.n !== 0) log(g, actor, a.n === -1 ? "is searching their library" : `is looking at the top ${a.n} of their library`);
      return;
    }
    case "reveal": {
      const c = mine(a.iid);
      c.revealedTo = g.players.map((p) => p.id);
      log(g, actor, `revealed ${c.name}`);
      return;
    }
    case "life":
    case "poison": {
      const p = getPlayer(g, a.player);
      const d = clampInt(a.delta, -1000, 1000);
      if (a.t === "life") p.life += d;
      else p.poison = Math.max(0, p.poison + d);
      log(g, actor, `${p.name}: ${a.t === "life" ? "life" : "poison"} ${d > 0 ? "+" : ""}${d} (now ${a.t === "life" ? p.life : p.poison})`);
      return;
    }
    case "cmdDamage": {
      // Commander combat damage is also life loss (CR 903.10a, 120.3); this records it and changes life.
      const p = getPlayer(g, a.player);
      const d = clampInt(a.delta, -100, 100);
      const owner = g.players.find((x) => a.key.startsWith(`${x.id}:`));
      if (!owner) throw new ActionError("Unknown commander");
      p.commanderDamage[a.key] = Math.max(0, (p.commanderDamage[a.key] ?? 0) + d);
      p.life -= d;
      log(g, actor, `${p.name} took ${d} commander damage from ${owner.name}'s commander (total ${p.commanderDamage[a.key]})`);
      return;
    }
    case "playerCounter": {
      const kind = String(a.kind).slice(0, 24);
      const v = (me.counters[kind] ?? 0) + clampInt(a.delta, -100, 100);
      if (v <= 0) delete me.counters[kind];
      else me.counters[kind] = v;
      return;
    }
    case "token": {
      const count = clampInt(a.count, 1, 50);
      const name = String(a.name).slice(0, 60) || "Token";
      const oracleId = typeof a.oracle_id === "string" ? a.oracle_id : "";
      let first = "";
      for (let i = 0; i < count; i++) {
        const iid = newIid(g);
        first ||= iid;
        g.cards[iid] = { ...baseCard(iid, oracleId, name, actor, "battlefield"), token: true, pt: typeof a.pt === "string" ? a.pt.slice(0, 9) : undefined };
        me.zones.battlefield.push(iid);
      }
      log(g, actor, `created ${count} ${name} token${count > 1 ? "s" : ""}`, {
        kind: "zone",
        iid: first,
        oracle_id: oracleId,
        from: null,
        to: "battlefield",
        player: actor,
        controller: actor,
      });
      return;
    }
    case "copy": {
      const c = card(a.iid);
      if (c.zone !== "battlefield" || c.faceDown) throw new ActionError("Can only copy face-up permanents");
      const iid = newIid(g);
      g.cards[iid] = { ...baseCard(iid, c.oracle_id, c.name, actor, "battlefield"), token: true, pt: c.pt, face: c.face };
      me.zones.battlefield.push(iid);
      log(g, actor, `created a token copy of ${c.name}`, { kind: "zone", iid, oracle_id: c.oracle_id, from: null, to: "battlefield", player: actor, controller: actor });
      return;
    }
    case "nextStep":
    case "setStep": {
      if (g.turn.active !== actor) throw new ActionError("Only the active player changes steps");
      const i = STEPS.indexOf(g.turn.step);
      if (a.t === "setStep" && !STEPS.includes(a.step)) throw new ActionError("Bad step");
      const next = a.t === "setStep" ? a.step : STEPS[i + 1];
      if (!next) return applyAction(g, actor, { t: "passTurn" }, rng);
      g.turn.step = next;
      if (next === "cleanup") me.peek = 0;
      log(g, actor, `→ ${STEP_LABELS[next]}`, { kind: "step", step: next, active: actor, turn: g.turn.number });
      return;
    }
    case "passTurn": {
      if (g.turn.active !== actor && g.hostId !== actor) throw new ActionError("Only the active player passes the turn");
      const alive = alivePlayers(g);
      if (alive.length === 0) return;
      const idx = alive.findIndex((p) => p.id === g.turn.active);
      const next = alive[(idx + 1) % alive.length]!;
      g.turn = { active: next.id, number: g.turn.number + 1, step: "untap" };
      // Untap step (CR 502.3): the active player's permanents untap.
      for (const iid of next.zones.battlefield) g.cards[iid]!.tapped = false;
      log(g, null, `Turn ${g.turn.number}: ${next.name}`, { kind: "step", step: "untap", active: next.id, turn: g.turn.number });
      g.turn.step = "upkeep";
      log(g, next.id, `→ ${STEP_LABELS.upkeep}`, { kind: "step", step: "upkeep", active: next.id, turn: g.turn.number });
      return;
    }
    case "stackPush": {
      const text = String(a.text).slice(0, 500);
      g.stack.push({ id: `s${g.nextId++}`, controller: actor, source: a.source, text });
      log(g, actor, `put on the stack: ${text}`);
      return;
    }
    case "stackResolve":
    case "stackRemove": {
      const item = g.stack.find((s) => s.id === a.id);
      if (!item) throw new ActionError("Not on the stack");
      if (item.controller !== actor && g.turn.active !== actor) throw new ActionError("Only its controller or the active player can do that");
      if (item.iid) {
        const c = g.cards[item.iid];
        const to: ZoneName = a.t === "stackResolve" ? (a.to && ZONES.includes(a.to) ? a.to : "battlefield") : "graveyard";
        if (c) moveCard(g, c.iid, to, item.controller, { silent: false });
      }
      g.stack = g.stack.filter((s) => s.id !== a.id);
      log(g, actor, `${a.t === "stackResolve" ? "resolved" : "removed"}: ${item.text}`);
      return;
    }
    case "mulligan": {
      // Shuffle hand into library and draw seven; put cards on the bottom yourself (London mulligan, CR 103.5).
      for (const iid of [...me.zones.hand]) moveCard(g, iid, "library", actor, { silent: true });
      applyAction(g, actor, { t: "shuffle" }, rng);
      me.mulligans++;
      drawCards(g, me, 7, actor);
      log(g, actor, `took mulligan #${me.mulligans} (first one in multiplayer is free, CR 103.5c; bottom the rest yourself)`);
      return;
    }
    case "roll": {
      const sides = clampInt(a.sides, 2, 100);
      log(g, actor, `rolled a d${sides}: ${1 + Math.floor(rng() * sides)}`);
      return;
    }
    case "coin":
      log(g, actor, `flipped a coin: ${rng() < 0.5 ? "heads" : "tails"}`);
      return;
    case "concede": {
      me.conceded = true;
      log(g, actor, "conceded");
      if (g.turn.active === actor) applyAction(g, actor, { t: "passTurn" }, rng);
      return;
    }
    case "chat": {
      const text = String(a.text).trim().slice(0, 300);
      if (text) log(g, actor, `💬 ${text}`);
      return;
    }
    default:
      throw new ActionError("Unknown action");
  }
}

/** Life ≤ 0, 10 poison, or 21 damage from one commander (CR 704.5a, 704.5c, 903.10a). */
export function lossReasons(g: GameState, p: PlayerState): string[] {
  const out: string[] = [];
  if (p.life <= 0) out.push("life at 0 or less");
  if (p.poison >= 10) out.push("10 poison counters");
  if (g.settings.commanderDamage) for (const v of Object.values(p.commanderDamage)) if (v >= 21) out.push("21 commander damage");
  return out;
}
