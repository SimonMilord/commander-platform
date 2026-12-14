import { useEffect, useRef, useState } from "react";
import { librarySearchFor, type CardView, type GameAction, type PlayerView, type ZoneName } from "@cp/shared";
import { useCard } from "../cardCache";

export interface MenuTarget {
  card: CardView;
  x: number;
  y: number;
}

const MOVE_TARGETS: { to: ZoneName; label: string; pos?: "top" | "bottom" }[] = [
  { to: "battlefield", label: "Battlefield" },
  { to: "hand", label: "Hand" },
  { to: "graveyard", label: "Graveyard" },
  { to: "exile", label: "Exile" },
  { to: "command", label: "Command zone" },
  { to: "library", label: "Library (top)", pos: "top" },
  { to: "library", label: "Library (bottom)", pos: "bottom" },
];

/** Context menu for a card the user controls. */
export function CardMenu({
  target,
  me,
  players,
  act,
  onClose,
  searchLibrary,
}: {
  target: MenuTarget;
  me: string;
  players: PlayerView[];
  act: (a: GameAction) => void;
  onClose: () => void;
  /** Opens the player's library, pre-filtered (fetch lands, tutors). */
  searchLibrary?: (filter?: string, tapped?: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { card } = target;
  const info = useCard(card.oracle_id || null);
  const [counterKind, setCounterKind] = useState("+1/+1");

  // onClose is a new function on every parent render: read it through a ref so the listeners
  // (and the focus hand-off) are set up once per opened menu.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onClose = () => onCloseRef.current();
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    // Keyboard (E9-2): focus moves into the menu, arrows move between items, Escape closes and
    // focus goes back to the card that opened it.
    const opener = document.activeElement as HTMLElement | null;
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>("button, input, select") ?? [])];
    (items()[0] ?? ref.current)?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const list = items();
        const i = list.indexOf(document.activeElement as HTMLElement);
        list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
        e.preventDefault();
      }
    };
    setTimeout(() => window.addEventListener("mousedown", close), 0);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
      if (opener?.isConnected) opener.focus();
    };
  }, [card.iid]);

  const mine = card.zone === "battlefield" ? card.controller === me : card.owner === me;
  // Fetch lands and other "search your library" permanents (battlefield) or spells (stack, hand).
  const fetch = !card.hidden && info?.oracle_text && (card.zone === "battlefield" || card.zone === "stack") ? librarySearchFor(info.oracle_text) : null;
  const run = (a: GameAction) => {
    act(a);
    onClose();
  };
  const left = Math.min(target.x, window.innerWidth - 230);
  const top = Math.min(target.y, window.innerHeight - 420);

  const item = (label: string, a: GameAction, hint?: string) => (
    <button key={label} role="menuitem" onClick={() => run(a)} className="flex w-full justify-between gap-4 px-3 py-1.5 text-left text-sm hover:bg-ink-800 focus:bg-ink-800 focus:outline-none">
      <span>{label}</span>
      {hint && <span className="text-ink-400">{hint}</span>}
    </button>
  );

  return (
    <div ref={ref} tabIndex={-1} role="menu" aria-label={card.hidden ? "Card actions" : `${card.name} actions`} className="fixed z-50 w-56 overflow-hidden rounded-lg border border-ink-700 bg-ink-900 py-1 shadow-2xl" style={{ left, top }}>
      <div className="truncate border-b border-ink-800 px-3 pb-1.5 pt-1 text-xs font-medium text-ink-400">{card.hidden ? "Card" : card.name}</div>
      {!mine && (card.zone === "graveyard" || card.zone === "exile") && (
        <>
          {item("Reanimate (to my battlefield)", { t: "move", iid: card.iid, to: "battlefield" })}
          {card.zone === "graveyard" && item("Exile", { t: "move", iid: card.iid, to: "exile" })}
        </>
      )}
      {!mine && card.zone !== "graveyard" && card.zone !== "exile" && <p className="px-3 py-2 text-sm text-ink-400">Not your card.</p>}
      {mine && (
        <>
          {(card.zone === "hand" || card.zone === "command") && item("Cast (to stack)", { t: "cast", iid: card.iid }, "dbl-click")}
          {card.zone === "hand" && item("Play to battlefield", { t: "move", iid: card.iid, to: "battlefield" })}
          {card.zone === "hand" && item("Reveal to all", { t: "reveal", iid: card.iid })}
          {card.zone === "battlefield" && item(card.tapped ? "Untap" : "Tap", { t: "tap", iids: [card.iid], tapped: !card.tapped }, "dbl-click")}
          {fetch && searchLibrary && (
            <button
              role="menuitem"
              onClick={() => {
                if (fetch.sacrifice && card.zone === "battlefield") act({ t: "sacrifice", iid: card.iid });
                searchLibrary(fetch.filter, fetch.tapped);
                onClose();
              }}
              className="flex w-full justify-between gap-4 px-3 py-1.5 text-left text-sm text-gold-400 hover:bg-ink-800 focus:bg-ink-800 focus:outline-none"
            >
              {fetch.sacrifice && card.zone === "battlefield" ? "Sacrifice and search library" : "Search library"}
            </button>
          )}
          {card.zone === "battlefield" && item("Sacrifice", { t: "sacrifice", iid: card.iid })}
          {card.zone === "battlefield" && info?.back_image_normal && item("Transform / flip", { t: "flip", iid: card.iid })}
          {card.zone === "battlefield" && item(card.faceDown ? "Turn face up" : "Turn face down", { t: "faceDown", iid: card.iid, value: !card.faceDown })}
          {card.zone === "battlefield" && item("Create token copy", { t: "copy", iid: card.iid })}
          {card.zone === "battlefield" && (
            <div className="flex items-center gap-1 px-3 py-1.5 text-sm">
              <select
                value={counterKind}
                onChange={(e) => setCounterKind(e.target.value)}
                className="min-w-0 flex-1 rounded border border-ink-700 bg-ink-950 px-1 py-0.5 text-xs"
              >
                {["+1/+1", "-1/-1", "loyalty", "charge", "shield", "stun", "lore", "time", "oil"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <button className="rounded px-2 hover:bg-ink-800" onClick={() => act({ t: "counter", iid: card.iid, kind: counterKind, delta: -1 })}>
                −
              </button>
              <button className="rounded px-2 hover:bg-ink-800" onClick={() => act({ t: "counter", iid: card.iid, kind: counterKind, delta: 1 })}>
                +
              </button>
            </div>
          )}
          {card.zone === "battlefield" && players.filter((p) => p.id !== me && !p.conceded).length > 0 && (
            <div className="px-3 py-1.5 text-sm">
              <span className="text-xs text-ink-400">Give control to</span>
              <div className="mt-1 flex flex-wrap gap-1">
                {players
                  .filter((p) => p.id !== card.controller && !p.conceded)
                  .map((p) => (
                    <button key={p.id} className="rounded border border-ink-700 px-1.5 text-xs hover:bg-ink-800" onClick={() => run({ t: "move", iid: card.iid, to: "battlefield", toPlayer: p.id })}>
                      {p.name}
                    </button>
                  ))}
              </div>
            </div>
          )}
          <div className="my-1 border-t border-ink-800" />
          {MOVE_TARGETS.filter((m) => m.to !== card.zone || m.to === "library").map((m) => item(`→ ${m.label}`, { t: "move", iid: card.iid, to: m.to, pos: m.pos }))}
          {card.zone !== "battlefield" && item("→ Battlefield (tapped)", { t: "move", iid: card.iid, to: "battlefield", tapped: true })}
        </>
      )}
    </div>
  );
}
