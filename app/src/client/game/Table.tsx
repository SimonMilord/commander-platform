import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  lossReasonsForView,
  matchesLibraryFilter,
  librarySearchFor,
  STEP_LABELS,
  STEPS,
  triggersFor,
  type CardView,
  type GameAction,
  type GameView,
  type PlayerView,
  type TriggerCard,
  type TriggerReminder,
} from "@cp/shared";
import { getCachedCard, useCards } from "../cardCache";
import { CardSearchBox } from "../components/CardSearchBox";
import { Button } from "../components/ui";
import { CardMenu, type MenuTarget } from "./CardMenu";
import { GameCard } from "./GameCard";
import { PlayerBoard } from "./PlayerBoard";
import { useRules } from "../pages/RulesPage";
import { searchRules } from "@cp/shared";

type Layout = "gallery" | "focus";

type UndoFn = (op: "request" | "approve" | "decline") => void;

export function Table({ view, act, rtt, undo }: { view: GameView; act: (a: GameAction) => void; rtt: number | null; undo: UndoFn }) {
  const me = view.me;
  const mePlayer = view.players.find((p) => p.id === me) ?? null;
  const [layout, setLayout] = useState<Layout>(() => (localStorage.getItem("cp-layout") as Layout) ?? "gallery");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [zone, setZone] = useState<{ player: string; zone: "graveyard" | "exile" | "library"; filter?: string; tapped?: boolean } | null>(null);
  const [dialog, setDialog] = useState<"token" | "cmd" | "rules" | null>(null);
  // Below 1280 px the log/stack column becomes a drawer so the boards keep their width (E9-1).
  const [panelOpen, setPanelOpen] = useState(false);
  const isActive = view.turn.active === me;

  useEffect(() => localStorage.setItem("cp-layout", layout), [layout]);

  // Keyboard shortcuts (E7-7).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (!mePlayer) return;
      if (e.key === "d") act({ t: "draw", n: 1 });
      else if (e.key === "u") act({ t: "untapAll" });
      else if (e.key === "n" && isActive) act({ t: "nextStep" });
      else if (e.key === "t" && isActive) act({ t: "passTurn" });
      else if (e.key === "Escape") setPanelOpen(false);
      else if (e.key === "g") setLayout((l) => (l === "gallery" ? "focus" : "gallery"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [act, isActive, mePlayer]);

  const reminders = useTriggerReminders(view);

  const openZone = useCallback((p: PlayerView, z: "graveyard" | "exile" | "library") => setZone({ player: p.id, zone: z }), []);
  // Fetch lands and tutors: show the whole library, pre-filtered by what the card asks for.
  const searchLibrary = useCallback(
    (filter = "", tapped = false) => {
      if (!me) return;
      act({ t: "peek", n: -1 });
      setZone({ player: me, zone: "library", filter, tapped });
    },
    [act, me],
  );
  const boardProps = (p: PlayerView, compact: boolean) => ({
    player: p,
    me,
    active: view.turn.active === p.id,
    compact,
    act,
    openMenu: setMenu,
    openZone,
    onFocus: () => {
      setFocusId(p.id);
      setLayout("focus");
    },
    focused: layout === "focus" && (focusId ?? me ?? view.turn.active) === p.id,
    lossReasons: lossReasonsForView(view, p),
  });

  const focused = view.players.find((p) => p.id === (focusId ?? view.turn.active)) ?? view.players[0]!;
  const others = view.players.filter((p) => p.id !== focused.id);

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col">
      <PhaseBar view={view} act={act} isActive={isActive} rtt={rtt} layout={layout} setLayout={setLayout} openDialog={setDialog} undo={undo} togglePanel={() => setPanelOpen((o) => !o)} panelBadge={reminders.items.length + view.stack.length} />
      <UndoBanner view={view} undo={undo} />
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
          {layout === "gallery" ? (
            <div
              // One column on phones, two on tablets, three for 5-6 players on wide screens.
              className={`grid min-h-0 flex-1 auto-rows-[minmax(240px,1fr)] gap-3 overflow-auto ${
                view.players.length <= 2 ? "grid-cols-1" : view.players.length <= 4 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
              }`}
            >
              {view.players.map((p) => (
                <PlayerBoard key={p.id} {...boardProps(p, view.players.length > 2)} />
              ))}
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="flex gap-3 overflow-x-auto">
                {others.map((p) => (
                  <button key={p.id} onClick={() => setFocusId(p.id)} className="w-64 shrink-0 text-left">
                    <MiniBoard player={p} active={view.turn.active === p.id} />
                  </button>
                ))}
              </div>
              <div className="flex min-h-0 flex-1">
                <PlayerBoard {...boardProps(focused, false)} />
              </div>
            </div>
          )}
          {mePlayer && <Hand player={mePlayer} act={act} openMenu={setMenu} searchLibrary={() => searchLibrary()} openGraveyard={() => openZone(mePlayer, "graveyard")} />}
        </div>
        {panelOpen && <div className="fixed inset-0 z-30 bg-black/50 xl:hidden" onClick={() => setPanelOpen(false)} aria-hidden="true" />}
        <Sidebar
          view={view}
          act={act}
          reminders={reminders}
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          searchLibrary={(filter, tapped) => {
            setPanelOpen(false);
            searchLibrary(filter, tapped);
          }}
        />
      </div>

      {menu && me && <CardMenu target={menu} me={me} players={view.players} act={act} onClose={() => setMenu(null)} searchLibrary={searchLibrary} />}
      {zone && (
        <ZoneViewer
          view={view}
          playerId={zone.player}
          zone={zone.zone}
          initialFilter={zone.filter}
          tappedDefault={zone.tapped}
          onClose={() => {
            if (zone.zone === "library" && zone.player === me) act({ t: "peek", n: 0 });
            setZone(null);
          }}
          openMenu={setMenu}
          act={act}
        />
      )}
      {dialog === "token" && <TokenDialog act={act} onClose={() => setDialog(null)} />}
      {dialog === "cmd" && <CommanderDamage view={view} act={act} onClose={() => setDialog(null)} />}
      {dialog === "rules" && <RulesDrawer onClose={() => setDialog(null)} />}
    </div>
  );
}

function PhaseBar({
  view,
  act,
  isActive,
  rtt,
  layout,
  setLayout,
  openDialog,
  undo,
  togglePanel,
  panelBadge,
}: {
  togglePanel: () => void;
  panelBadge: number;
  view: GameView;
  act: (a: GameAction) => void;
  undo: UndoFn;
  isActive: boolean;
  rtt: number | null;
  layout: Layout;
  setLayout: (l: Layout) => void;
  openDialog: (d: "token" | "cmd" | "rules") => void;
}) {
  const active = view.players.find((p) => p.id === view.turn.active);
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-ink-800 bg-ink-950 px-3 py-2">
      <span className="text-sm">
        Turn {view.turn.number} · <span className="font-medium text-gold-400">{active?.name}</span>
        {isActive && <span className="ml-2 animate-pulse rounded bg-gold-500 px-1.5 py-0.5 text-xs font-semibold text-ink-950">Your turn</span>}
      </span>
      <ol className="flex max-w-full gap-0.5 overflow-x-auto whitespace-nowrap text-xs">
        {STEPS.map((s) => (
          <li key={s}>
            <button
              disabled={!isActive}
              onClick={() => act({ t: "setStep", step: s })}
              className={`rounded px-1.5 py-1 ${view.turn.step === s ? "bg-gold-500 text-ink-950" : "text-ink-400 enabled:hover:bg-ink-800 enabled:hover:text-ink-50"}`}
            >
              {STEP_LABELS[s]}
            </button>
          </li>
        ))}
      </ol>
      {isActive && (
        <>
          <Button className="!py-1" onClick={() => act({ t: "nextStep" })} title="Shortcut: n">
            Next step
          </Button>
          <Button variant="primary" className="!py-1" onClick={() => act({ t: "passTurn" })} title="Shortcut: t">
            Pass turn
          </Button>
        </>
      )}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
        {view.me && (
          <>
            <Button
              variant="ghost"
              className="!py-1"
              disabled={!view.lastUndoable || !!view.undoRequest}
              onClick={() => undo("request")}
              title={view.lastUndoable ? `Undo: ${view.lastUndoable.label}` : "Nothing to undo"}
            >
              Undo
            </Button>
            <Button variant="ghost" className="!py-1" onClick={() => act({ t: "untapAll" })} title="Shortcut: u">
              Untap all
            </Button>
            <Button variant="ghost" className="!py-1" onClick={() => openDialog("token")}>
              Token
            </Button>
            <Button variant="ghost" className="!py-1" onClick={() => openDialog("cmd")}>
              Cmdr dmg
            </Button>
            <Button variant="ghost" className="!py-1" onClick={() => act({ t: "roll", sides: 6 })}>
              d6
            </Button>
            <Button variant="ghost" className="!py-1" onClick={() => act({ t: "roll", sides: 20 })}>
              d20
            </Button>
            <Button variant="ghost" className="!py-1" onClick={() => act({ t: "coin" })}>
              Coin
            </Button>
          </>
        )}
        <Button variant="ghost" className="!py-1" onClick={() => openDialog("rules")}>
          Rules
        </Button>
        <div className="flex rounded-lg border border-ink-700 text-xs">
          {(["gallery", "focus"] as const).map((l) => (
            <button key={l} onClick={() => setLayout(l)} className={`px-2 py-1 capitalize ${layout === l ? "bg-ink-800 text-ink-50" : "text-ink-400"}`} title="Shortcut: g">
              {l === "gallery" ? "All players" : "Focus"}
            </button>
          ))}
        </div>
        <Button variant="ghost" className="relative !py-1 xl:hidden" onClick={togglePanel} aria-label={`Log, stack and reminders${panelBadge ? ` (${panelBadge} waiting)` : ""}`}>
          Log
          {panelBadge > 0 && (
            <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-gold-500 px-1 text-[10px] font-semibold text-ink-950">{panelBadge}</span>
          )}
        </Button>
        {rtt !== null && (
          <span className={`text-xs tabular-nums ${rtt < 150 ? "text-emerald-300" : rtt < 300 ? "text-amber-300" : "text-red-300"}`} title="Round trip to the game server">
            {rtt} ms
          </span>
        )}
      </div>
    </div>
  );
}

function MiniBoard({ player, active }: { player: PlayerView; active: boolean }) {
  const ids = player.zones.battlefield.filter((c) => !c.hidden && c.oracle_id).map((c) => c.oracle_id);
  useCards(ids);
  return (
    <div className={`rounded-lg border bg-ink-900 p-2 ${active ? "border-gold-500/70" : "border-ink-800 hover:border-ink-600"}`}>
      <div className="flex items-center justify-between text-sm">
        <span className="truncate font-medium">{player.name}</span>
        <span className="font-semibold tabular-nums">{player.life}</span>
      </div>
      <div className="mt-1 flex h-12 flex-wrap gap-0.5 overflow-hidden">
        {player.zones.battlefield.slice(0, 24).map((c) => (
          <GameCard key={c.iid} card={c} width={22} />
        ))}
      </div>
      <div className="mt-1 text-[10px] text-ink-400">
        ✋ {player.handCount} · 📚 {player.libraryCount} · {player.zones.battlefield.length} permanents
      </div>
    </div>
  );
}

function Hand({
  player,
  act,
  openMenu,
  searchLibrary,
  openGraveyard,
}: {
  player: PlayerView;
  act: (a: GameAction) => void;
  openMenu: (t: MenuTarget) => void;
  searchLibrary: () => void;
  openGraveyard: () => void;
}) {
  const cards = player.zones.hand;
  useCards(cards.map((c) => c.oracle_id).filter(Boolean));
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("text/x-iid")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const iid = e.dataTransfer.getData("text/x-iid");
        if (iid) act({ t: "move", iid, to: "hand" });
      }}
      className={`flex min-h-[120px] shrink-0 items-end gap-1.5 overflow-x-auto rounded-xl border px-3 py-2 ${over ? "border-gold-500/60 bg-gold-500/10" : "border-ink-800 bg-ink-900/70"}`}
    >
      <span className="mr-2 self-center text-xs text-ink-400 [writing-mode:vertical-rl]">Hand ({cards.length})</span>
      {/* Library and graveyard shortcuts: always visible, even when the piles are scrolled out of a small board. */}
      <div className="mr-2 flex shrink-0 flex-col gap-1 self-center">
        <Button className="!px-2 !py-1 text-xs" onClick={() => act({ t: "draw", n: 1 })} title="Shortcut: d">
          Draw
        </Button>
        <Button className="!px-2 !py-1 text-xs" onClick={searchLibrary}>
          Search library
        </Button>
        <Button className="!px-2 !py-1 text-xs" onClick={openGraveyard}>
          Graveyard ({player.zones.graveyard.length})
        </Button>
      </div>
      {cards.map((c) => {
        const info = getCachedCard(c.oracle_id);
        const isLand = info?.type_line.includes("Land") ?? false;
        return (
          <div key={c.iid} className="transition-transform hover:-translate-y-2">
            <GameCard
              card={c}
              width={84}
              draggable
              onClick={(e) => openMenu({ card: c, x: e.clientX, y: e.clientY })}
              onDoubleClick={() => act(isLand ? { t: "move", iid: c.iid, to: "battlefield" } : { t: "cast", iid: c.iid })}
            />
          </div>
        );
      })}
      {cards.length === 0 && <span className="self-center text-xs text-ink-400">Your hand is empty</span>}
    </div>
  );
}

function Sidebar({
  view,
  act,
  reminders,
  open,
  onClose,
  searchLibrary,
}: {
  view: GameView;
  act: (a: GameAction) => void;
  reminders: ReturnType<typeof useTriggerReminders>;
  open: boolean;
  onClose: () => void;
  searchLibrary: (filter?: string, tapped?: boolean) => void;
}) {
  const [chat, setChat] = useState("");
  const wide = useMediaQuery("(min-width: 1280px)");
  const logRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [view.log.length]);
  const name = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? "";
  useCards(view.stack.map((s) => s.card?.oracle_id ?? "").filter(Boolean));

  return (
    <aside
      aria-label="Stack, log and chat"
      // Off-screen drawer: keep it out of the tab order and screen readers until opened.
      inert={!open && !wide}
      className={`fixed inset-y-0 right-0 z-40 flex w-80 max-w-[90vw] flex-col gap-3 overflow-hidden bg-ink-950 p-3 shadow-2xl transition-transform duration-150 motion-reduce:transition-none xl:static xl:z-auto xl:max-w-none xl:translate-x-0 xl:shrink-0 xl:bg-transparent xl:p-0 xl:shadow-none ${
        open ? "translate-x-0" : "translate-x-full"
      }`}
    >
      <button onClick={onClose} className="self-end rounded px-2 py-1 text-sm text-ink-400 hover:text-ink-50 xl:hidden">
        Close
      </button>
      {reminders.items.length > 0 && (
        <section className="rounded-xl border border-gold-500/50 bg-gold-500/5 p-3">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gold-400">Trigger reminders</h2>
          <ul className="max-h-48 space-y-2 overflow-auto">
            {reminders.items.map((r) => (
              <li key={r.key} className="rounded-lg bg-ink-900 p-2 text-xs">
                <div className="font-medium text-ink-50">{r.name}</div>
                <p className="mt-0.5 text-ink-200">{r.text}</p>
                <div className="mt-1.5 flex gap-1">
                  <Button
                    className="!px-2 !py-0.5 text-xs"
                    variant="primary"
                    onClick={() => {
                      act({ t: "stackPush", text: `${r.name}: ${r.text}`, source: r.iid });
                      reminders.dismiss(r.key);
                    }}
                  >
                    Put on stack
                  </Button>
                  <Button className="!px-2 !py-0.5 text-xs" variant="ghost" onClick={() => reminders.dismiss(r.key)}>
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10px] text-ink-400">Suggestions from card text. Check conditions yourself.</p>
        </section>
      )}

      <section className="rounded-xl border border-ink-800 bg-ink-900/70 p-3">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Stack {view.stack.length > 0 && `(${view.stack.length})`}</h2>
        {view.stack.length === 0 ? (
          <p className="text-xs text-ink-400">Empty</p>
        ) : (
          <ol className="max-h-56 space-y-1.5 overflow-auto">
            {[...view.stack].reverse().map((s, i) => {
              const info = s.card ? getCachedCard(s.card.oracle_id) : undefined;
              const toGrave = info && /\b(Instant|Sorcery)\b/.test(info.type_line);
              const canAct = s.controller === view.me || view.turn.active === view.me;
              // Tutors and ramp spells: resolve, then open the library with the card's filter.
              const tutor = s.controller === view.me && info?.oracle_text ? librarySearchFor(info.oracle_text) : null;
              return (
                <li key={s.id} className={`rounded-lg p-2 text-xs ${i === 0 ? "bg-ink-800 ring-1 ring-gold-500/40" : "bg-ink-950"}`}>
                  <div className="text-ink-400">{name(s.controller)}</div>
                  <div className="text-ink-50">{s.text}</div>
                  {canAct && (
                    <div className="mt-1 flex gap-1">
                      <Button className="!px-2 !py-0.5 text-xs" onClick={() => act({ t: "stackResolve", id: s.id, to: toGrave ? "graveyard" : "battlefield" })}>
                        Resolve
                      </Button>
                      {tutor && (
                        <Button
                          className="!px-2 !py-0.5 text-xs"
                          variant="primary"
                          onClick={() => {
                            act({ t: "stackResolve", id: s.id, to: toGrave ? "graveyard" : "battlefield" });
                            searchLibrary(tutor.filter, tutor.tapped);
                          }}
                        >
                          Resolve and search
                        </Button>
                      )}
                      <Button className="!px-2 !py-0.5 text-xs" variant="ghost" onClick={() => act({ t: "stackRemove", id: s.id })}>
                        Counter / remove
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-ink-800 bg-ink-900/70 p-3">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Log</h2>
        <ol ref={logRef} className="min-h-0 flex-1 space-y-0.5 overflow-auto text-xs">
          {view.log.map((l) => (
            <li key={l.seq} className={l.player ? "text-ink-200" : "text-gold-400"}>
              {l.player && <span className="font-medium text-ink-50">{name(l.player)} </span>}
              {l.text}
            </li>
          ))}
        </ol>
        {view.me && (
          <form
            className="mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (chat.trim()) act({ t: "chat", text: chat });
              setChat("");
            }}
          >
            <input
              value={chat}
              onChange={(e) => setChat(e.target.value)}
              placeholder="Say something…"
              className="w-full rounded-lg border border-ink-700 bg-ink-950 px-2 py-1.5 text-xs focus:border-gold-500 focus:outline-none"
            />
          </form>
        )}
        {view.me && (
          <button
            onClick={() => window.confirm("Concede this game?") && act({ t: "concede" })}
            className="mt-2 self-start text-[11px] text-ink-400 hover:text-red-300"
          >
            Concede
          </button>
        )}
      </section>
    </aside>
  );
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink-950/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`max-h-[85vh] w-full overflow-auto rounded-xl border border-ink-700 bg-ink-900 p-5 shadow-2xl ${wide ? "max-w-4xl" : "max-w-lg"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-medium">{title}</h2>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-50" aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ZoneViewer({
  view,
  playerId,
  zone,
  initialFilter = "",
  tappedDefault = false,
  onClose,
  openMenu,
  act,
}: {
  view: GameView;
  playerId: string;
  zone: "graveyard" | "exile" | "library";
  initialFilter?: string;
  tappedDefault?: boolean;
  onClose: () => void;
  openMenu: (t: MenuTarget) => void;
  act: (a: GameAction) => void;
}) {
  const player = view.players.find((p) => p.id === playerId)!;
  const mine = player.id === view.me;
  const all: CardView[] = zone === "library" ? player.peek ?? [] : [...player.zones[zone]].reverse();
  const info = useCards(all.map((c) => c.oracle_id).filter(Boolean));
  const [filter, setFilter] = useState(initialFilter);
  const [tapped, setTapped] = useState(tappedDefault);
  const cards = all.filter((c) => {
    const i = info.get(c.oracle_id);
    return matchesLibraryFilter(filter, c.name, i?.type_line ?? "");
  });
  const searching = zone === "library" && player.peek !== null && all.length === player.libraryCount;
  const title = zone === "library" ? `${player.name}'s library${searching ? "" : " (top first)"}` : `${player.name}'s ${zone}`;

  // Quick moves under each card. Another player's graveyard or exile: reanimate or exile only.
  const quick = (c: CardView): [string, GameAction][] => {
    if (!view.me) return [];
    if (zone === "library")
      return [
        [tapped ? "Battlefield (tapped)" : "Battlefield", { t: "move", iid: c.iid, to: "battlefield", tapped }],
        ["Hand", { t: "move", iid: c.iid, to: "hand" }],
        ["Graveyard", { t: "move", iid: c.iid, to: "graveyard" }],
      ];
    if (mine)
      return [
        ["Hand", { t: "move", iid: c.iid, to: "hand" }],
        ["Battlefield", { t: "move", iid: c.iid, to: "battlefield" }],
        ...(zone === "graveyard" ? ([["Exile", { t: "move", iid: c.iid, to: "exile" }]] as [string, GameAction][]) : []),
      ];
    return [
      ["Reanimate", { t: "move", iid: c.iid, to: "battlefield" }],
      ...(zone === "graveyard" ? ([["Exile", { t: "move", iid: c.iid, to: "exile" }]] as [string, GameAction][]) : []),
    ];
  };

  return (
    <Modal title={`${title} · ${cards.length}${cards.length !== all.length ? ` of ${all.length}` : ""}`} onClose={onClose} wide>
      {all.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <input
            autoFocus
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by name or type: land, Swamp or Forest, creature…"
            aria-label="Filter cards"
            className="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-950 px-3 py-1.5 text-sm focus:border-gold-500 focus:outline-none"
          />
          {zone === "library" && mine && (
            <label className="flex items-center gap-1.5 text-sm text-ink-200">
              <input type="checkbox" checked={tapped} onChange={(e) => setTapped(e.target.checked)} />
              Enters tapped
            </label>
          )}
        </div>
      )}
      {all.length === 0 && <p className="text-sm text-ink-400">{zone === "library" ? "Nothing to look at." : "Empty."}</p>}
      {all.length > 0 && cards.length === 0 && <p className="text-sm text-ink-400">No card matches “{filter}”.</p>}
      <div className="flex flex-wrap gap-3">
        {cards.map((c) => (
          <div key={c.iid} className="flex w-[110px] flex-col gap-1">
            <GameCard card={c} width={110} draggable={mine} onClick={(e) => openMenu({ card: c, x: e.clientX, y: e.clientY })} />
            <div className="flex flex-wrap gap-1">
              {quick(c).map(([label, a]) => (
                <button key={label} onClick={() => act(a)} className="rounded border border-ink-700 px-1.5 py-0.5 text-[11px] text-ink-200 hover:border-gold-500 hover:text-ink-50">
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {zone === "library" && mine && <Button variant="primary" onClick={() => { act({ t: "shuffle" }); onClose(); }}>Shuffle and close</Button>}
        {zone === "graveyard" && view.me && player.zones.graveyard.length > 0 && (
          <Button variant="danger" onClick={() => window.confirm(`Exile all ${player.zones.graveyard.length} cards in ${mine ? "your" : `${player.name}'s`} graveyard?`) && act({ t: "exileGraveyard", player: player.id })}>
            Exile whole graveyard
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>
    </Modal>
  );
}

function TokenDialog({ act, onClose }: { act: (a: GameAction) => void; onClose: () => void }) {
  const [count, setCount] = useState(1);
  const [name, setName] = useState("");
  const [pt, setPt] = useState("1/1");
  return (
    <Modal title="Create tokens" onClose={onClose}>
      <label className="text-sm text-ink-400">How many</label>
      <input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className="mt-1 w-24 rounded-lg border border-ink-700 bg-ink-950 px-2 py-1.5" />
      <p className="mt-4 text-sm text-ink-400">Search a token (Scryfall token data)…</p>
      <div className="mt-1">
        <CardSearchBox
          placeholder="e.g. Treasure, Soldier"
          options={{ deckCardsOnly: false }}
          onPick={(h) => {
            act({ t: "token", oracle_id: h.oracle_id, name: h.name, count });
            onClose();
          }}
        />
      </div>
      <p className="mt-4 text-sm text-ink-400">…or make a custom one</p>
      <div className="mt-1 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="min-w-0 flex-1 rounded-lg border border-ink-700 bg-ink-950 px-2 py-1.5 text-sm" />
        <input value={pt} onChange={(e) => setPt(e.target.value)} placeholder="P/T" className="w-20 rounded-lg border border-ink-700 bg-ink-950 px-2 py-1.5 text-sm" />
        <Button
          variant="primary"
          disabled={!name.trim()}
          onClick={() => {
            act({ t: "token", oracle_id: "", name: name.trim(), count, pt: pt.trim() || undefined });
            onClose();
          }}
        >
          Create
        </Button>
      </div>
    </Modal>
  );
}

/** Commander damage matrix (E7-4): rows are commanders, columns are players who took the damage. */
function CommanderDamage({ view, act, onClose }: { view: GameView; act: (a: GameAction) => void; onClose: () => void }) {
  const commanders = view.players.flatMap((p) =>
    Object.keys(p.commanderCasts).map((key) => {
      const visible = [...p.zones.command, ...p.zones.battlefield].find((c) => c.commanderKey === key);
      return { key, owner: p, name: visible?.name ?? `${p.name}'s commander` };
    }),
  );
  return (
    <Modal title="Commander damage" onClose={onClose} wide>
      <p className="mb-3 text-xs text-ink-400">Combat damage from a commander also lowers life. 21 from one commander loses the game (CR 903.10a).</p>
      <div className="overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="p-2 text-left text-ink-400">Commander → player</th>
              {view.players.map((p) => (
                <th key={p.id} className="p-2 text-center font-medium">
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {commanders.map((c) => (
              <tr key={c.key} className="border-t border-ink-800">
                <td className="p-2">
                  <div>{c.name}</div>
                  <div className="text-xs text-ink-400">{c.owner.name}</div>
                </td>
                {view.players.map((p) => {
                  const v = p.commanderDamage[c.key] ?? 0;
                  return (
                    <td key={p.id} className="p-2 text-center">
                      {p.id === c.owner.id ? (
                        <span className="text-ink-400">—</span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button className="h-6 w-6 rounded hover:bg-ink-800" onClick={() => act({ t: "cmdDamage", player: p.id, key: c.key, delta: -1 })}>
                            −
                          </button>
                          <span className={`min-w-[2ch] tabular-nums ${v >= 21 ? "font-semibold text-red-400" : v >= 15 ? "text-amber-300" : ""}`}>{v}</span>
                          <button className="h-6 w-6 rounded hover:bg-ink-800" onClick={() => act({ t: "cmdDamage", player: p.id, key: c.key, delta: 1 })}>
                            +
                          </button>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/** Watches new log events and suggests triggers for my permanents (Epic 8). */
function useTriggerReminders(view: GameView) {
  const [items, setItems] = useState<TriggerReminder[]>([]);
  const seen = useRef<number>(view.seq);
  const me = view.me;
  const mine = useMemo(() => view.players.find((p) => p.id === me)?.zones.battlefield ?? [], [view, me]);
  useCards(mine.map((c) => c.oracle_id).filter(Boolean));

  useEffect(() => {
    if (!me) return;
    const fresh = view.log.filter((l) => l.seq > seen.current && l.event);
    seen.current = view.seq;
    if (fresh.length === 0) return;
    const toTrigger = (c: CardView): TriggerCard | null => {
      const info = c.oracle_id ? getCachedCard(c.oracle_id) : undefined;
      return info && !c.faceDown ? { iid: c.iid, oracle_id: c.oracle_id, name: info.name, controller: c.controller, oracle_text: info.oracle_text } : null;
    };
    const bf = mine.map(toTrigger).filter((x): x is TriggerCard => !!x);
    const found: TriggerReminder[] = [];
    for (const l of fresh) {
      const ev = l.event!;
      let subject: TriggerCard | undefined;
      if (ev.kind !== "step" && ev.oracle_id) {
        const info = getCachedCard(ev.oracle_id);
        if (info) subject = { iid: ev.iid, oracle_id: ev.oracle_id, name: info.name, controller: ev.kind === "zone" ? ev.controller : ev.controller, oracle_text: info.oracle_text };
      }
      found.push(...triggersFor(ev, me, bf, subject));
    }
    if (found.length) setItems((prev) => [...prev, ...found.filter((f) => !prev.some((p) => p.key === f.key))].slice(-12));
  }, [view, me, mine]);

  return { items, dismiss: (key: string) => setItems((prev) => prev.filter((p) => p.key !== key)) };
}

/** In-game rules lookup (E3-5). Card rulings are on each card's page (hover, then open from the card search). */
function RulesDrawer({ onClose }: { onClose: () => void }) {
  const doc = useRules();
  const [q, setQ] = useState("");
  const hits = useMemo(() => (doc ? searchRules(doc, q, 30) : []), [doc, q]);
  return (
    <Modal title="Rules lookup" onClose={onClose} wide>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Rule number or words, e.g. 903.9 or ward"
        className="w-full rounded-lg border border-ink-700 bg-ink-950 px-3 py-2 focus:border-gold-500 focus:outline-none"
      />
      {doc === null && <p className="mt-3 text-sm text-ink-400">The Comprehensive Rules haven't been imported yet.</p>}
      <ol className="mt-3 space-y-2">
        {hits.map((h) => (
          <li key={`${h.kind}:${h.id}`} className="rounded-lg bg-ink-950 p-3 text-sm">
            <span className="font-mono text-gold-400">{h.kind === "glossary" ? h.id : h.id}</span>
            <p className="mt-1 whitespace-pre-line text-ink-200">{h.text}</p>
          </li>
        ))}
      </ol>
    </Modal>
  );
}

/** Undo needs every other connected player's OK (E6-6). */
function UndoBanner({ view, undo }: { view: GameView; undo: UndoFn }) {
  const r = view.undoRequest;
  if (!r || !view.me) return null;
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? "A player";
  const mine = r.by === view.me;
  const mustAnswer = r.waitingFor.includes(view.me);
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-gold-500/40 bg-gold-500/10 px-3 py-2 text-sm">
      <span>
        <span className="font-medium">{mine ? "You" : name(r.by)}</span> asked to undo: <span className="text-ink-200">{r.label}</span>
      </span>
      {mustAnswer && (
        <>
          <Button variant="primary" className="!py-1" onClick={() => undo("approve")}>
            Allow
          </Button>
          <Button className="!py-1" onClick={() => undo("decline")}>
            Decline
          </Button>
        </>
      )}
      {!mustAnswer && r.waitingFor.length > 0 && <span className="text-ink-400">Waiting for {r.waitingFor.map(name).join(", ")}</span>}
      {mine && (
        <Button variant="ghost" className="!py-1" onClick={() => undo("decline")}>
          Cancel
        </Button>
      )}
    </div>
  );
}

function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}
