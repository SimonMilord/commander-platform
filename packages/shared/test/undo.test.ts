import { describe, expect, it } from "vitest";
import {
  applyAction,
  cleanSettings,
  newGame,
  newPlayer,
  recordUndo,
  requestUndo,
  restoreSnapshot,
  snapshotOf,
  startGame,
  voteUndo,
  type DeckContent,
  type GameAction,
  type GameState,
} from "../src/index.js";

const rng = () => 0.42;
const deck: DeckContent = { commanders: [{ oracle_id: "c", name: "Cmd", qty: 1 }], cards: [{ oracle_id: "x", name: "Forest", qty: 20 }] };

function setup(n = 3): GameState {
  const g = newGame({ id: "g", code: "ABCDEF", host: { id: "p0", name: "P0" }, settings: cleanSettings({}) });
  for (let i = 0; i < n; i++) g.players.push(newPlayer(`p${i}`, `P${i}`, i, 40));
  startGame(g, g.players.map((p) => ({ playerId: p.id, content: deck })), rng);
  return g;
}

/** What the server does for each action. */
function act(g: GameState, actor: string, a: GameAction, store: Map<number, GameState>) {
  const id = g.nextId++;
  const snap = snapshotOf(g);
  applyAction(g, actor, a, rng);
  store.set(id, snap);
  recordUndo(g, { id, actor, label: a.t });
}

describe("undo with consent", () => {
  it("needs every other connected player to agree, then restores the state", () => {
    const g = setup();
    const store = new Map<number, GameState>();
    act(g, "p0", { t: "life", player: "p1", delta: -5 }, store);
    expect(g.players[1]!.life).toBe(35);
    expect(requestUndo(g, "p0")).toBe(false);
    expect(voteUndo(g, "p1", true)).toBe("pending");
    expect(voteUndo(g, "p2", true)).toBe("approved");
    const id = g.undoRequest!.id;
    const restored = restoreSnapshot(g, store.get(id)!, id, "P0");
    expect(restored.players[1]!.life).toBe(40);
    expect(restored.log.at(-1)!.text).toContain("Undone");
    expect(restored.seq).toBeGreaterThan(g.seq - 1);
    expect(restored.undo).toEqual([]);
  });

  it("is cancelled by a decline or by a new action", () => {
    const g = setup();
    const store = new Map<number, GameState>();
    act(g, "p0", { t: "draw", n: 1 }, store);
    requestUndo(g, "p0");
    expect(voteUndo(g, "p1", false)).toBe("declined");
    expect(g.undoRequest).toBeNull();
    requestUndo(g, "p0");
    act(g, "p1", { t: "draw", n: 1 }, store);
    expect(g.undoRequest).toBeNull();
  });

  it("happens at once when nobody else is connected", () => {
    const g = setup();
    g.players[1]!.connected = false;
    g.players[2]!.conceded = true;
    const store = new Map<number, GameState>();
    act(g, "p0", { t: "draw", n: 1 }, store);
    expect(requestUndo(g, "p0")).toBe(true);
  });

  it("keeps only the last five actions and never reuses card ids", () => {
    const g = setup();
    const store = new Map<number, GameState>();
    for (let i = 0; i < 7; i++) act(g, "p0", { t: "life", player: "p0", delta: 1 }, store);
    expect(g.undo).toHaveLength(5);
    const hand = g.players[0]!.zones.hand[0]!;
    act(g, "p0", { t: "move", iid: hand, to: "battlefield" }, store);
    const id = g.undo!.at(-1)!.id;
    requestUndo(g, "p0");
    voteUndo(g, "p1", true);
    voteUndo(g, "p2", true);
    const restored = restoreSnapshot(g, store.get(id)!, id, "P0");
    expect(restored.players[0]!.zones.battlefield).toHaveLength(0);
    expect(restored.nextId).toBeGreaterThanOrEqual(g.nextId);
    expect(restored.undo).toHaveLength(4);
  });

  it("refuses when there's nothing to undo", () => {
    expect(() => requestUndo(setup(), "p0")).toThrow("Nothing to undo");
  });
});

import { applyPatch, baselineOf, diffView, viewFor } from "../src/index.js";

describe("view patches", () => {
  it("sends only changed players and new log lines, and rebuilds the same view", () => {
    const g = setup();
    const before = viewFor(g, "p0");
    const base = baselineOf(before);
    applyAction(g, "p1", { t: "life", player: "p1", delta: -3 }, rng);
    const after = viewFor(g, "p0");
    const patch = diffView(base, after)!;
    expect(patch.players?.map((p) => p.id)).toEqual(["p1"]);
    expect(patch.log).toHaveLength(1);
    expect(patch.turn).toBeUndefined();
    expect(applyPatch(before, patch)).toEqual(after);
  });

  it("asks for a full state when the seating changes", () => {
    const g = setup();
    const base = baselineOf(viewFor(g, "p0"));
    g.players.push(newPlayer("p9", "P9", 9, 40));
    expect(diffView(base, viewFor(g, "p0"))).toBeNull();
  });
});

describe("applyPatch", () => {
  it("ignores log lines it already has", () => {
    const g = setup();
    const before = viewFor(g, "p0");
    const base = baselineOf(before);
    applyAction(g, "p0", { t: "draw", n: 1 }, rng);
    const patch = diffView(base, viewFor(g, "p0"))!;
    const once = applyPatch(before, patch);
    expect(applyPatch(once, patch).log).toEqual(once.log);
  });
});
