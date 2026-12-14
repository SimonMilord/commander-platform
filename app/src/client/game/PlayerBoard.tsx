import { useState } from "react";
import { typeGroup, type CardView, type GameAction, type PlayerView, type ZoneName } from "@cp/shared";
import { getCachedCard, useCards } from "../cardCache";
import { GameCard } from "./GameCard";
import type { MenuTarget } from "./CardMenu";

export interface BoardProps {
  player: PlayerView;
  me: string | null;
  active: boolean;
  compact: boolean;
  act: (a: GameAction) => void;
  openMenu: (t: MenuTarget) => void;
  openZone: (player: PlayerView, zone: "graveyard" | "exile" | "library") => void;
  onFocus?: () => void;
  focused?: boolean;
  lossReasons: string[];
}

function lane(c: CardView): "creatures" | "other" | "lands" {
  if (c.hidden || c.faceDown) return "creatures";
  if (!c.oracle_id) return c.pt ? "creatures" : "other";
  const info = getCachedCard(c.oracle_id);
  if (!info) return "other";
  const g = typeGroup(info.type_line.split(" // ")[c.face] ?? info.type_line);
  return g === "Land" ? "lands" : g === "Creature" ? "creatures" : "other";
}

/** Drop target that moves a dragged card into a zone. */
function useDrop(act: (a: GameAction) => void, to: ZoneName, enabled: boolean, toPlayer?: string) {
  const [over, setOver] = useState(false);
  if (!enabled) return { over: false, props: {} };
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes("text/x-iid")) {
          e.preventDefault();
          setOver(true);
        }
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setOver(false);
        const iid = e.dataTransfer.getData("text/x-iid");
        if (iid) act({ t: "move", iid, to, toPlayer });
      },
    },
  };
}

export function PlayerBoard({ player, me, active, compact, act, openMenu, openZone, onFocus, focused, lossReasons }: BoardProps) {
  const isMe = player.id === me;
  const all = [...player.zones.battlefield, ...player.zones.command, ...player.zones.graveyard.slice(-1), ...player.zones.exile.slice(-1)];
  useCards(all.filter((c) => !c.hidden && c.oracle_id).map((c) => c.oracle_id));
  const width = compact ? 56 : 84;
  const bf = useDrop(act, "battlefield", isMe, me ?? undefined);
  const lanes = { creatures: [] as CardView[], other: [] as CardView[], lands: [] as CardView[] };
  for (const c of player.zones.battlefield) lanes[lane(c)].push(c);

  const cardProps = (c: CardView) => ({
    card: c,
    width,
    draggable: isMe,
    onClick: (e: React.MouseEvent) => openMenu({ card: c, x: e.clientX, y: e.clientY }),
    onDoubleClick: isMe && c.zone === "battlefield" ? () => act({ t: "tap", iids: [c.iid], tapped: !c.tapped }) : undefined,
  });

  const taxes = Object.entries(player.commanderCasts).filter(([, n]) => n > 0);
  const lost = lossReasons.length > 0 || player.conceded;

  return (
    <section
      className={`flex min-h-0 w-full min-w-0 flex-col rounded-xl border bg-ink-900/70 ${active ? "border-gold-500/70 shadow-[0_0_0_1px_rgba(226,184,92,0.25)]" : "border-ink-800"} ${lost ? "opacity-60" : ""}`}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink-800 px-3 py-2">
        <button onClick={onFocus} className={`flex items-center gap-2 font-medium ${focused ? "text-gold-400" : "hover:text-gold-400"}`} title="Focus this player">
          <span className={`h-2 w-2 rounded-full ${player.connected ? "bg-emerald-400" : "bg-ink-600"}`} title={player.connected ? "Connected" : "Disconnected"} />
          {player.name}
          {active && <span className="rounded bg-gold-500/20 px-1.5 text-[10px] uppercase tracking-wide text-gold-400">Active</span>}
        </button>
        <div className="flex items-center gap-1">
          <button aria-label={`Lower ${player.name}'s life`} onClick={() => act({ t: "life", player: player.id, delta: -1 })} className="h-6 w-6 rounded hover:bg-ink-800">
            −
          </button>
          <span className={`min-w-[2.5ch] text-center text-lg font-semibold tabular-nums ${player.life <= 0 ? "text-red-400" : ""}`} title="Life">
            {player.life}
          </span>
          <button aria-label={`Raise ${player.name}'s life`} onClick={() => act({ t: "life", player: player.id, delta: 1 })} className="h-6 w-6 rounded hover:bg-ink-800">
            +
          </button>
        </div>
        {player.poison > 0 && <span className="text-sm text-emerald-300" title="Poison counters">☠ {player.poison}</span>}
        {Object.entries(player.counters).map(([k, n]) => (
          <span key={k} className="text-xs text-ink-400">
            {k} {n}
          </span>
        ))}
        {taxes.map(([key, n]) => (
          <span key={key} className="text-xs text-ink-400" title="Commander tax (CR 903.8)">
            Tax +{2 * n}
          </span>
        ))}
        <span className="ml-auto text-xs text-ink-400">
          ✋ {player.handCount} · 📚 {player.libraryCount}
        </span>
        {lost && <span className="w-full text-xs text-red-300">{player.conceded ? "Conceded" : `Should lose: ${lossReasons.join(", ")}`}</span>}
      </header>

      <div className="flex min-h-0 flex-1 gap-2 p-2">
        <div
          {...bf.props}
          className={`flex min-h-[90px] min-w-0 flex-1 flex-col gap-2 overflow-auto rounded-lg p-1 ${bf.over ? "bg-gold-500/10 ring-1 ring-gold-500/50" : ""}`}
        >
          {(["creatures", "other", "lands"] as const).map((l) => (
            <div key={l} className="flex min-h-[20px] shrink-0 flex-wrap items-start gap-1.5">
              {lanes[l].map((c) => (
                <GameCard key={c.iid} {...cardProps(c)} />
              ))}
            </div>
          ))}
          {player.zones.battlefield.length === 0 && <p className="m-auto text-xs text-ink-400">{isMe ? "Drag cards here" : "No permanents"}</p>}
        </div>

        <div className="flex shrink-0 flex-col gap-1.5 overflow-y-auto">
          <Pile label="Command" cards={player.zones.command} width={compact ? 40 : 56} isMe={isMe} act={act} to="command" onCard={(c, e) => openMenu({ card: c, x: e.clientX, y: e.clientY })} showAll />
          <LibraryPile player={player} isMe={isMe} width={compact ? 40 : 56} act={act} openZone={openZone} />
          <Pile label="Graveyard" cards={player.zones.graveyard} width={compact ? 40 : 56} isMe={isMe} act={act} to="graveyard" onOpen={() => openZone(player, "graveyard")} />
          <Pile label="Exile" cards={player.zones.exile} width={compact ? 40 : 56} isMe={isMe} act={act} to="exile" onOpen={() => openZone(player, "exile")} />
        </div>
      </div>
    </section>
  );
}

function Pile({
  label,
  cards,
  width,
  isMe,
  act,
  to,
  onOpen,
  onCard,
  showAll,
}: {
  label: string;
  cards: CardView[];
  width: number;
  isMe: boolean;
  act: (a: GameAction) => void;
  to: ZoneName;
  onOpen?: () => void;
  onCard?: (c: CardView, e: React.MouseEvent) => void;
  showAll?: boolean;
}) {
  const drop = useDrop(act, to, isMe);
  const top = cards[cards.length - 1];
  return (
    <div {...drop.props} className={`rounded-md p-0.5 ${drop.over ? "bg-gold-500/10 ring-1 ring-gold-500/50" : ""}`}>
      <div className="mb-0.5 text-center text-[10px] text-ink-400">
        {label} {cards.length > 0 && `(${cards.length})`}
      </div>
      {showAll ? (
        <div className="flex flex-col items-center gap-1">
          {cards.map((c) => (
            <GameCard key={c.iid} card={c} width={width} draggable={isMe} onClick={(e) => onCard?.(c, e)} />
          ))}
          {cards.length === 0 && <div className="rounded-[var(--radius-card)] border border-dashed border-ink-700" style={{ width, height: width * 1.39 }} />}
        </div>
      ) : top ? (
        <button onClick={onOpen} className="block">
          <GameCard card={top} width={width} draggable={isMe} />
        </button>
      ) : (
        <div className="rounded-[var(--radius-card)] border border-dashed border-ink-700" style={{ width, height: width * 1.39 }} />
      )}
    </div>
  );
}

function LibraryPile({
  player,
  isMe,
  width,
  act,
  openZone,
}: {
  player: PlayerView;
  isMe: boolean;
  width: number;
  act: (a: GameAction) => void;
  openZone: BoardProps["openZone"];
}) {
  const drop = useDrop(act, "library", isMe);
  const [menu, setMenu] = useState(false);
  return (
    <div {...drop.props} className={`relative rounded-md p-0.5 ${drop.over ? "bg-gold-500/10 ring-1 ring-gold-500/50" : ""}`}>
      <div className="mb-0.5 text-center text-[10px] text-ink-400">Library ({player.libraryCount})</div>
      <button
        disabled={!isMe}
        onClick={() => setMenu((m) => !m)}
        className="block rounded-[var(--radius-card)] border border-ink-600 bg-[repeating-linear-gradient(45deg,#232835,#232835_6px,#1b1f2a_6px,#1b1f2a_12px)] disabled:cursor-default"
        style={{ width, height: width * 1.39 }}
        aria-label="Library actions"
      />
      {menu && isMe && (
        <div className="absolute bottom-0 right-full z-30 mr-2 w-40 rounded-lg border border-ink-700 bg-ink-900 py-1 text-sm shadow-2xl" onMouseLeave={() => setMenu(false)}>
          {(
            [
              ["Draw 1", () => act({ t: "draw", n: 1 })],
              ["Draw…", () => ask("Draw how many?", (n) => act({ t: "draw", n }))],
              ["Look at top…", () => ask("Look at how many?", (n) => { act({ t: "peek", n }); openZone(player, "library"); })],
              ["Search library", () => { act({ t: "peek", n: -1 }); openZone(player, "library"); }],
              ["Mill…", () => ask("Mill how many?", (n) => act({ t: "mill", n }))],
              ["Exile top…", () => ask("Exile how many from the top?", (n) => act({ t: "exileTop", n }))],
              ["Exile top face down", () => act({ t: "exileTop", n: 1, faceDown: true })],
              ["Shuffle", () => act({ t: "shuffle" })],
              ["Mulligan", () => act({ t: "mulligan" })],
            ] as [string, () => void][]
          ).map(([label, fn]) => (
            <button key={label} className="block w-full px-3 py-1.5 text-left hover:bg-ink-800" onClick={() => { fn(); setMenu(false); }}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ask(question: string, then: (n: number) => void) {
  const v = window.prompt(question, "1");
  const n = Number(v);
  if (Number.isInteger(n) && n > 0) then(n);
}
