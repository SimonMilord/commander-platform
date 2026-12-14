/**
 * E6-7 load test: N simulated players (default 6) sign in as guests, import a deck, join one
 * game over WebSockets and play random table actions. Reports round trip per action, message
 * sizes, and what a game like this costs on the Durable Objects free plan.
 *
 *   npm run loadtest -w @cp/loadtest -- --url http://localhost:5173 --players 6 --actions 200
 *
 * Needs guest sign-in (AUTH_MODE=guest) and card data (cards:seed:local is enough).
 */
import { applyPatch, type GameAction, type GameView, type SearchEntry, type ServerMessage } from "@cp/shared";

const arg = (n: string, d: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1]! : d;
};
const BASE = arg("--url", "http://localhost:5173");
const PLAYERS = Number(arg("--players", "6"));
const ACTIONS = Number(arg("--actions", "200")); // per player
const DELAY = Number(arg("--delay", "50")); // ms between a player's actions

async function signIn(name: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/guest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(`guest sign-in failed: ${res.status} (is AUTH_MODE "guest"?)`);
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error("no session cookie");
  return cookie;
}

async function api<T>(cookie: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: { cookie, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return (await res.json()) as T;
}

/** Any 100-card pile is fine for load: commander + 99 copies of one card from the index. */
async function makeDeck(cookie: string): Promise<string> {
  const status = await api<{ version: string; index_chunks: number }>(cookie, "/api/cards/status");
  if (!status.index_chunks) throw new Error("card database is empty: run npm run cards:seed:local");
  const entries = await api<SearchEntry[]>(cookie, `/api/cards/index/0?v=${status.version}`);
  const commander = entries.find((e) => e[6] & 4) ?? entries[0]!;
  const filler = entries.find((e) => e[0] !== commander[0] && e[6] & 2) ?? commander;
  const { id } = await api<{ id: string }>(cookie, "/api/decks", {
    method: "POST",
    body: JSON.stringify({
      name: "Load test",
      color_identity: "",
      content: { commanders: [{ oracle_id: commander[0], name: commander[1], qty: 1 }], cards: [{ oracle_id: filler[0], name: filler[1], qty: 99 }] },
    }),
  });
  return id;
}

interface Client {
  name: string;
  ws: WebSocket;
  view: GameView | null;
  pending: Map<number, number>;
  rtts: number[];
  bytesIn: number;
  messagesIn: number;
  sent: number;
  errors: string[];
  waiters: ((v: GameView) => void)[];
}

function connect(code: string, cookie: string, name: string): Promise<Client> {
  const url = `${BASE.replace(/^http/, "ws")}/api/games/${code}/ws`;
  // Node's WebSocket (undici) accepts extra headers; browsers send the cookie automatically.
  const ws = new WebSocket(url, { headers: { cookie } } as unknown as string[]);
  const c: Client = { name, ws, view: null, pending: new Map(), rtts: [], bytesIn: 0, messagesIn: 0, sent: 0, errors: [], waiters: [] };
  ws.onmessage = (e) => {
    const text = String(e.data);
    c.bytesIn += text.length;
    c.messagesIn++;
    const msg = JSON.parse(text) as ServerMessage;
    if (msg.type === "state" || msg.type === "patch") {
      const v = msg.type === "state" ? msg.view : c.view ? applyPatch(c.view, msg.patch) : null;
      if (v) {
        c.view = v;
        c.waiters.splice(0).forEach((w) => w(v));
      }
    }
    if ((msg.type === "state" || msg.type === "patch" || msg.type === "error") && msg.ack !== undefined) {
      const t = c.pending.get(msg.ack);
      if (t !== undefined) {
        c.rtts.push(performance.now() - t);
        c.pending.delete(msg.ack);
      }
      if (msg.type === "error") c.errors.push(msg.message);
    }
  };
  return new Promise((resolve, reject) => {
    ws.onopen = () => resolve(c);
    ws.onerror = () => reject(new Error(`WebSocket failed for ${name}`));
  });
}

let nextId = 1;
function send(c: Client, m: Record<string, unknown>) {
  const id = nextId++;
  c.pending.set(id, performance.now());
  c.sent++;
  c.ws.send(JSON.stringify({ ...m, id }));
}

const until = (c: Client, ok: (v: GameView) => boolean) =>
  new Promise<GameView>((resolve) => {
    if (c.view && ok(c.view)) return resolve(c.view);
    const check = (v: GameView) => (ok(v) ? resolve(v) : c.waiters.push(check));
    c.waiters.push(check);
  });

function randomAction(c: Client): GameAction {
  const v = c.view!;
  const me = v.players.find((p) => p.name === c.name)!;
  const r = Math.random();
  const hand = me.zones.hand;
  const bf = me.zones.battlefield;
  if (r < 0.25 && bf.length) {
    const card = bf[Math.floor(Math.random() * bf.length)]!;
    return { t: "tap", iids: [card.iid], tapped: !card.tapped };
  }
  if (r < 0.45 && hand.length) return { t: "move", iid: hand[0]!.iid, to: "battlefield" };
  if (r < 0.55 && bf.length > 3) return { t: "move", iid: bf[0]!.iid, to: "graveyard" };
  if (r < 0.7) return { t: "life", player: v.players[Math.floor(Math.random() * v.players.length)]!.id, delta: Math.random() < 0.5 ? -1 : 1 };
  if (r < 0.8 && bf.length) return { t: "counter", iid: bf[0]!.iid, kind: "+1/+1", delta: 1 };
  if (r < 0.9 && me.libraryCount > 0) return { t: "draw", n: 1 };
  return { t: "chat", text: "gg" };
}

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]! : NaN;
};

async function main() {
  console.log(`Load test: ${PLAYERS} players x ${ACTIONS} actions against ${BASE}`);
  const names = Array.from({ length: PLAYERS }, (_, i) => `Bot ${i + 1}`);
  const cookies = await Promise.all(names.map(signIn));
  const decks = await Promise.all(cookies.map(makeDeck));
  const { code } = await api<{ code: string }>(cookies[0]!, "/api/games", {
    method: "POST",
    body: JSON.stringify({ settings: { maxPlayers: PLAYERS, name: "Load test" } }),
  });
  const clients: Client[] = [];
  for (let i = 0; i < PLAYERS; i++) clients.push(await connect(code, cookies[i]!, names[i]!));
  await until(clients[0]!, (v) => v.players.length === PLAYERS);
  clients.forEach((c, i) => send(c, { type: "lobby", op: "selectDeck", deckId: decks[i] }));
  await until(clients[0]!, (v) => v.players.every((p) => p.deckId));
  send(clients[0]!, { type: "lobby", op: "start" });
  await Promise.all(clients.map((c) => until(c, (v) => v.status === "playing")));
  for (const c of clients) {
    c.rtts = [];
    c.bytesIn = 0;
    c.messagesIn = 0;
    c.sent = 0;
  }

  const started = performance.now();
  await Promise.all(
    clients.map(async (c) => {
      for (let i = 0; i < ACTIONS; i++) {
        send(c, { type: "action", action: randomAction(c) });
        await new Promise((r) => setTimeout(r, DELAY));
      }
    }),
  );
  await new Promise((r) => setTimeout(r, 1000));
  const seconds = (performance.now() - started) / 1000;
  clients.forEach((c) => c.ws.close());

  const rtts = clients.flatMap((c) => c.rtts);
  const sent = clients.reduce((n, c) => n + c.sent, 0);
  const msgsIn = clients.reduce((n, c) => n + c.messagesIn, 0);
  const bytesIn = clients.reduce((n, c) => n + c.bytesIn, 0);
  const errors = clients.flatMap((c) => c.errors);
  const lost = clients.reduce((n, c) => n + c.pending.size, 0);
  const result = {
    players: PLAYERS,
    actionsSent: sent,
    seconds: Number(seconds.toFixed(1)),
    actionsPerSecond: Number((sent / seconds).toFixed(1)),
    roundTripMs: { p50: Math.round(pct(rtts, 50)), p95: Math.round(pct(rtts, 95)), max: Math.round(pct(rtts, 100)) },
    unanswered: lost,
    serverErrors: errors.length,
    messagesReceived: msgsIn,
    avgMessageKB: Number((bytesIn / Math.max(1, msgsIn) / 1024).toFixed(1)),
    // Durable Objects free plan: incoming WebSocket messages are billed 20:1 against 100,000 requests/day.
    billedRequestsForThisRun: Math.ceil(sent / 20),
  };
  console.log(JSON.stringify(result, null, 2));
  if (errors.length) console.log("Sample errors:", [...new Set(errors)].slice(0, 5));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
