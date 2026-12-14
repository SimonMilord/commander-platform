import { describe, expect, it } from "vitest";
import { applyAction, cleanSettings, lossReasons, newGame, newPlayer, startGame, viewFor, type DeckContent, type GameState } from "../src/index.js";

let seed = 1;
const rng = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const deck = (prefix: string): DeckContent => ({
  commanders: [{ oracle_id: `${prefix}-cmd`, name: `${prefix} Commander`, qty: 1 }],
  cards: [
    { oracle_id: `${prefix}-land`, name: "Forest", qty: 90 },
    { oracle_id: `${prefix}-ring`, name: "Sol Ring", qty: 9 },
  ],
});

function setup(): GameState {
  const g = newGame({ id: "g", code: "ABCDEF", host: { id: "a", name: "Ann" }, settings: cleanSettings({}) });
  g.players.push(newPlayer("a", "Ann", 0, 40), newPlayer("b", "Bob", 1, 40));
  startGame(g, [{ playerId: "a", content: deck("a") }, { playerId: "b", content: deck("b") }], rng);
  return g;
}

describe("startGame", () => {
  it("deals seven, puts commanders in the command zone and sets 40 life", () => {
    const g = setup();
    for (const p of g.players) {
      expect(p.zones.hand).toHaveLength(7);
      expect(p.zones.library).toHaveLength(92);
      expect(p.zones.command).toHaveLength(1);
      expect(p.life).toBe(40);
    }
    expect(g.status).toBe("playing");
  });
});

describe("views hide hidden information", () => {
  it("shows my hand to me only and never sends libraries", () => {
    const g = setup();
    const va = viewFor(g, "a");
    const me = va.players.find((p) => p.id === "a")!;
    const them = va.players.find((p) => p.id === "b")!;
    expect(me.zones.hand.every((c) => !c.hidden && c.oracle_id)).toBe(true);
    expect(them.zones.hand.every((c) => c.hidden && c.oracle_id === "")).toBe(true);
    expect(JSON.stringify(va)).not.toContain("b-ring\""); // b's library/hand contents absent
    expect(them.libraryCount).toBe(92);
  });

  it("hides face-down permanents from opponents", () => {
    const g = setup();
    const a = g.players.find((p) => p.id === "a")!;
    applyAction(g, "a", { t: "move", iid: a.zones.hand[0]!, to: "battlefield" }, rng);
    const iid = a.zones.battlefield[0]!;
    applyAction(g, "a", { t: "faceDown", iid, value: true }, rng);
    expect(viewFor(g, "b").players.find((p) => p.id === "a")!.zones.battlefield[0]!.hidden).toBe(true);
    expect(viewFor(g, "a").players.find((p) => p.id === "a")!.zones.battlefield[0]!.hidden).toBe(false);
  });
});

describe("actions", () => {
  it("gives moved cards a new id (CR 400.7) and blocks moving others' cards", () => {
    const g = setup();
    const a = g.players.find((p) => p.id === "a")!;
    const old = a.zones.hand[0]!;
    applyAction(g, "a", { t: "move", iid: old, to: "battlefield" }, rng);
    expect(g.cards[old]).toBeUndefined();
    expect(a.zones.battlefield).toHaveLength(1);
    expect(() => applyAction(g, "b", { t: "tap", iids: [a.zones.battlefield[0]!], tapped: true }, rng)).toThrow();
  });

  it("tracks commander tax when casting from the command zone", () => {
    const g = setup();
    const a = g.players.find((p) => p.id === "a")!;
    const key = "a:a-cmd";
    applyAction(g, "a", { t: "cast", iid: a.zones.command[0]! }, rng);
    expect(a.commanderCasts[key]).toBe(1);
    expect(g.stack).toHaveLength(1);
    applyAction(g, "a", { t: "stackResolve", id: g.stack[0]!.id }, rng);
    expect(a.zones.battlefield).toHaveLength(1);
    applyAction(g, "a", { t: "move", iid: a.zones.battlefield[0]!, to: "command" }, rng);
    applyAction(g, "a", { t: "cast", iid: a.zones.command[0]! }, rng);
    expect(g.stack[0]!.text).toContain("commander tax +2");
  });

  it("draws, mills, and shuffles with fresh ids", () => {
    const g = setup();
    const a = g.players.find((p) => p.id === "a")!;
    applyAction(g, "a", { t: "draw", n: 2 }, rng);
    expect(a.zones.hand).toHaveLength(9);
    applyAction(g, "a", { t: "mill", n: 3 }, rng);
    expect(a.zones.graveyard).toHaveLength(3);
    const before = new Set(a.zones.library);
    applyAction(g, "a", { t: "shuffle" }, rng);
    expect(a.zones.library.some((iid) => before.has(iid))).toBe(false);
    expect(a.zones.library).toHaveLength(87);
  });

  it("passes the turn, untaps the next player, and only lets the active player change steps", () => {
    const g = setup();
    const active = g.turn.active;
    const other = g.players.find((p) => p.id !== active)!;
    applyAction(g, other.id, { t: "move", iid: other.zones.hand[0]!, to: "battlefield" }, rng);
    applyAction(g, other.id, { t: "tap", iids: [other.zones.battlefield[0]!], tapped: true }, rng);
    expect(() => applyAction(g, other.id, { t: "nextStep" }, rng)).toThrow();
    applyAction(g, active, { t: "passTurn" }, rng);
    expect(g.turn.active).toBe(other.id);
    expect(g.turn.step).toBe("upkeep");
    expect(g.cards[other.zones.battlefield[0]!]!.tapped).toBe(false);
  });

  it("records commander damage, lowers life, and reports 21 as a loss", () => {
    const g = setup();
    applyAction(g, "a", { t: "cmdDamage", player: "b", key: "a:a-cmd", delta: 21 }, rng);
    const b = g.players.find((p) => p.id === "b")!;
    expect(b.life).toBe(19);
    expect(lossReasons(g, b)).toEqual(["21 commander damage"]);
  });

  it("removes tokens that leave the battlefield", () => {
    const g = setup();
    const a = g.players.find((p) => p.id === "a")!;
    applyAction(g, "a", { t: "token", oracle_id: "", name: "Soldier", count: 2, pt: "1/1" }, rng);
    expect(a.zones.battlefield).toHaveLength(2);
    applyAction(g, "a", { t: "move", iid: a.zones.battlefield[0]!, to: "graveyard" }, rng);
    expect(a.zones.graveyard).toHaveLength(0);
    expect(a.zones.battlefield).toHaveLength(1);
  });

  it("peeks at the top cards only in the owner's view", () => {
    const g = setup();
    applyAction(g, "a", { t: "peek", n: 3 }, rng);
    expect(viewFor(g, "a").players.find((p) => p.id === "a")!.peek).toHaveLength(3);
    expect(viewFor(g, "b").players.find((p) => p.id === "a")!.peek).toBeNull();
  });
});

describe("fetching, sacrificing and graveyards", () => {
  const p = (g: GameState, id: string) => g.players.find((x) => x.id === id)!;

  it("puts a searched card onto the battlefield tapped", () => {
    const g = setup();
    const iid = p(g, "a").zones.library[10]!;
    applyAction(g, "a", { t: "move", iid, to: "battlefield", tapped: true }, rng);
    const land = g.cards[p(g, "a").zones.battlefield[0]!]!;
    expect(land.tapped).toBe(true);
    expect(g.log.at(-1)!.text).toContain("battlefield (tapped)");
  });

  it("sacrifices a permanent into its owner's graveyard and fires a dies event", () => {
    const g = setup();
    applyAction(g, "a", { t: "move", iid: p(g, "a").zones.hand[0]!, to: "battlefield" }, rng);
    applyAction(g, "a", { t: "sacrifice", iid: p(g, "a").zones.battlefield[0]! }, rng);
    expect(p(g, "a").zones.battlefield).toHaveLength(0);
    expect(p(g, "a").zones.graveyard).toHaveLength(1);
    const last = g.log.at(-1)!;
    expect(last.text).toMatch(/^sacrificed /);
    expect(last.event).toMatchObject({ kind: "zone", from: "battlefield", to: "graveyard" });
  });

  it("lets a player reanimate an opponent's card under their own control, but not take it to hand", () => {
    const g = setup();
    applyAction(g, "b", { t: "move", iid: p(g, "b").zones.hand[0]!, to: "graveyard" }, rng);
    const dead = p(g, "b").zones.graveyard[0]!;
    expect(() => applyAction(g, "a", { t: "move", iid: dead, to: "hand" }, rng)).toThrow();
    applyAction(g, "a", { t: "move", iid: dead, to: "battlefield" }, rng);
    const back = g.cards[p(g, "a").zones.battlefield[0]!]!;
    expect(back.controller).toBe("a");
    expect(back.owner).toBe("b");
  });

  it("exiles a whole graveyard", () => {
    const g = setup();
    for (const iid of p(g, "b").zones.hand.slice(0, 3)) applyAction(g, "b", { t: "move", iid, to: "graveyard" }, rng);
    applyAction(g, "a", { t: "exileGraveyard", player: "b" }, rng);
    expect(p(g, "b").zones.graveyard).toHaveLength(0);
    expect(p(g, "b").zones.exile).toHaveLength(3);
  });

  it("keeps a dies event when a token is sacrificed", () => {
    const g = setup();
    applyAction(g, "a", { t: "token", oracle_id: "", name: "Soldier", count: 1, pt: "1/1" }, rng);
    applyAction(g, "a", { t: "sacrifice", iid: p(g, "a").zones.battlefield[0]! }, rng);
    expect(g.log.at(-1)!.event).toMatchObject({ kind: "zone", from: "battlefield", to: "graveyard" });
  });
});

describe("exiling from the top of the library", () => {
  it("exiles face up for everyone, or face down visible only to the owner", () => {
    const g = setup();
    const a = g.players.find((x) => x.id === "a")!;
    applyAction(g, "a", { t: "exileTop", n: 2 }, rng);
    expect(a.zones.exile).toHaveLength(2);
    expect(a.zones.library).toHaveLength(90);
    applyAction(g, "a", { t: "exileTop", n: 1, faceDown: true }, rng);
    const hiddenIid = a.zones.exile[2]!;
    const bobSees = viewFor(g, "b").players.find((x) => x.id === "a")!.zones.exile;
    expect(bobSees.find((c) => c.iid === hiddenIid)!.hidden).toBe(true);
    expect(viewFor(g, "a").players.find((x) => x.id === "a")!.zones.exile.find((c) => c.iid === hiddenIid)!.hidden).toBe(false);
  });
});
