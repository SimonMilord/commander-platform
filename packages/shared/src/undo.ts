/**
 * Undo with consent (E6-6). Before each action the server snapshots the state; a player can
 * ask to take back the most recent action, and it is undone once every other connected player
 * still in the game agrees (or right away if nobody else is there).
 */
import { ActionError, type GameState, type UndoEntry } from "./game.js";

export const UNDO_DEPTH = 5;

/** Snapshot to store before an action: the state without its log (the log is never rewound). */
export function snapshotOf(g: GameState): GameState {
  const copy = structuredClone(g);
  copy.log = [];
  copy.undo = [];
  copy.undoRequest = null;
  return copy;
}

/** Remember an action as undoable. Returns snapshot ids that fell off the end and can be deleted. */
export function recordUndo(g: GameState, entry: UndoEntry): number[] {
  g.undo = [...(g.undo ?? []), entry];
  g.undoRequest = null; // a new action cancels a pending request
  const dropped = g.undo.length > UNDO_DEPTH ? g.undo.splice(0, g.undo.length - UNDO_DEPTH) : [];
  return dropped.map((d) => d.id);
}

export function requiredApprovers(g: GameState, by: string): string[] {
  return g.players.filter((p) => p.id !== by && p.connected && !p.conceded).map((p) => p.id);
}

/** Ask to undo the latest action. Returns true when it can happen immediately. */
export function requestUndo(g: GameState, by: string): boolean {
  if (g.status !== "playing") throw new ActionError("The game is not running");
  const last = g.undo?.at(-1);
  if (!last) throw new ActionError("Nothing to undo");
  if (g.undoRequest) throw new ActionError("An undo is already waiting for answers");
  g.undoRequest = { id: last.id, by, label: last.label, approvals: [] };
  return requiredApprovers(g, by).length === 0;
}

export function voteUndo(g: GameState, voter: string, approve: boolean): "approved" | "declined" | "pending" {
  const req = g.undoRequest;
  if (!req) throw new ActionError("No undo is waiting");
  if (voter === req.by) {
    if (!approve) {
      g.undoRequest = null;
      return "declined";
    }
    throw new ActionError("You asked for this undo");
  }
  if (!approve) {
    g.undoRequest = null;
    return "declined";
  }
  if (!req.approvals.includes(voter)) req.approvals.push(voter);
  return requiredApprovers(g, req.by).every((id) => req.approvals.includes(id)) ? "approved" : "pending";
}

/**
 * Bring back a snapshot. The log keeps growing (with an "undid" line), ids keep counting up so
 * no card id is reused, and connection flags stay current.
 */
export function restoreSnapshot(current: GameState, snapshot: GameState, entryId: number, byName: string): GameState {
  const req = current.undoRequest;
  const restored: GameState = structuredClone(snapshot);
  restored.log = current.log;
  restored.seq = current.seq;
  restored.nextId = Math.max(current.nextId, snapshot.nextId);
  for (const p of restored.players) {
    const now = current.players.find((x) => x.id === p.id);
    if (now) p.connected = now.connected;
  }
  const idx = (current.undo ?? []).findIndex((u) => u.id === entryId);
  restored.undo = idx >= 0 ? (current.undo ?? []).slice(0, idx) : [];
  restored.undoRequest = null;
  restored.version = current.version;
  restored.seq++;
  restored.log.push({ seq: restored.seq, at: Date.now(), player: null, text: `Undone (asked by ${byName}): ${req?.label ?? "last action"}` });
  if (restored.log.length > 300) restored.log.splice(0, restored.log.length - 300);
  return restored;
}
