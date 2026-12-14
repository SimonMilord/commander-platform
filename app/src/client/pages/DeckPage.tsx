import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  bracketHint,
  deckCardCount,
  deckColorIdentity,
  deckStats,
  diffDecks,
  exportDeckText,
  FLAG_CAN_BE_COMMANDER,
  moveToCommanders,
  moveToMain,
  TYPE_ORDER,
  typeGroup,
  validateDeck,
  type CardSearchIndex,
  type DeckCard,
  type DeckContent,
  type DeckDetail,
  type DeckDiffLine,
  type SearchHit,
} from "@cp/shared";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { deckStore, type DeckDraft } from "../deckStore";
import { useCardIndex } from "../cardIndex";
import { CardHover } from "../components/CardPreview";
import { CardSearchBox } from "../components/CardSearchBox";
import { ColorIdentity } from "../components/ColorIdentity";
import { ManaCost } from "../components/ManaCost";
import { ManaCurve } from "../components/ManaCurve";
import { Button, PageLoading, Panel } from "../components/ui";

const clone = (c: DeckContent): DeckContent => JSON.parse(JSON.stringify(c)) as DeckContent;

export function DeckPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const idx = useCardIndex();
  const [deck, setDeck] = useState<DeckDetail | null>(null);
  const [content, setContent] = useState<DeckContent | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [tab, setTab] = useState<"cards" | "history" | "export">("cards");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();
  const [offline, setOffline] = useState(false);
  const [staleDraft, setStaleDraft] = useState<DeckDraft | null>(null);
  const [restored, setRestored] = useState(false);
  const [pendingSync, setPendingSync] = useState(false);
  // True once the user edits in this visit: a late server response must not overwrite their work.
  const touched = useRef(false);

  const apply = useCallback((d: DeckDetail, draft: DeckDraft | undefined) => {
    setDeck(d);
    if (touched.current) return;
    if (draft && draft.baseVersion === d.version) {
      setContent(clone(draft.content));
      setName(draft.name);
      setNote(draft.note);
      setRestored(true);
      setPendingSync(draft.pendingSync);
      setStaleDraft(null);
    } else {
      setContent(clone(d.content));
      setName(d.name);
      setStaleDraft(draft ?? null);
    }
  }, []);

  const load = useCallback(async () => {
    const [cached, draft] = await Promise.all([deckStore.getDeck(id), deckStore.getDraft(id)]);
    if (cached) apply(cached, draft);
    try {
      const d = await api.deck(id);
      setOffline(false);
      void deckStore.putDeck(d);
      apply(d, await deckStore.getDraft(id));
    } catch (err) {
      if (err instanceof ApiError) setError("Deck not found.");
      else if (cached) setOffline(true);
      else setError("You're offline and this deck isn't saved on this device yet.");
    }
  }, [id, apply]);
  useEffect(() => {
    touched.current = false;
    setRestored(false);
    void load();
  }, [load]);

  const dirty = !!deck && !!content && (JSON.stringify(content) !== JSON.stringify(deck.content) || name !== deck.name);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // Keep unsaved edits on this device (E4-7).
  useEffect(() => {
    if (!deck || !content) return;
    const t = setTimeout(() => {
      if (dirty) {
        void deckStore.putDraft(id, { name, content, note, baseVersion: deck.version, savedAt: new Date().toISOString(), pendingSync });
      } else if (!staleDraft) {
        void deckStore.clearDraft(id);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [id, deck, content, name, note, dirty, pendingSync, staleDraft]);

  const index = idx.state === "ready" ? idx.index : null;

  const save = useCallback(async () => {
    if (!content || !index) return;
    setSaving(true);
    try {
      await api.saveDeck(id, { name, content, color_identity: deckColorIdentity(content, index).join(""), note });
      await deckStore.clearDraft(id);
      touched.current = false;
      setNote("");
      setPendingSync(false);
      setRestored(false);
      setStaleDraft(null);
      await load();
    } catch (err) {
      if (err instanceof ApiError) setError("Couldn't save. Please try again.");
      else setPendingSync(true); // offline: the draft effect stores it; we retry when back online
    } finally {
      setSaving(false);
    }
  }, [content, index, id, name, note, load]);

  // Retry a save that failed while offline.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!pendingSync) return;
    const retry = () => void saveRef.current();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [pendingSync]);

  const analysis = useMemo(() => {
    if (!index || !content) return null;
    return {
      issues: validateDeck(content, index),
      stats: deckStats(content, index),
      bracket: bracketHint(content, index),
      identity: deckColorIdentity(content, index),
    };
  }, [index, content]);

  if (error) return <p className="text-ink-400">{error} <Link className="underline" to="/decks">Back to decks</Link></p>;
  if (!deck || !content) return <PageLoading label="Loading deck" />;

  const update = (fn: (c: DeckContent) => void) => {
    touched.current = true;
    setContent((prev) => {
      const next = clone(prev!);
      fn(next);
      return next;
    });
  };

  const setQty = (oracleId: string, qty: number) =>
    update((c) => {
      const card = c.cards.find((x) => x.oracle_id === oracleId);
      if (!card) return;
      if (qty <= 0) c.cards = c.cards.filter((x) => x.oracle_id !== oracleId);
      else card.qty = qty;
    });

  const addCard = (hit: SearchHit) =>
    update((c) => {
      const existing = c.cards.find((x) => x.oracle_id === hit.oracle_id);
      if (existing) existing.qty += 1;
      else c.cards.push({ oracle_id: hit.oracle_id, name: hit.name, qty: 1 });
    });

  async function remove() {
    if (!window.confirm(`Delete "${deck!.name}" and its history?`)) return;
    await api.deleteDeck(id);
    if (user) await deckStore.removeDeck(user.id, id);
    navigate("/decks");
  }

  const total = deckCardCount(content);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <input
            value={name}
            onChange={(e) => {
              touched.current = true;
              setName(e.target.value);
            }}
            aria-label="Deck name"
            className="w-full max-w-xl rounded-md border border-transparent bg-transparent px-1 text-2xl font-semibold hover:border-ink-700 focus:border-gold-500 focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3 px-1 text-sm text-ink-400">
            {analysis && <ColorIdentity colors={analysis.identity} />}
            <span className={total === 100 ? "" : "text-amber-300"}>{total} / 100 cards</span>
            <span>v{deck.version}</span>
            {analysis && <span>Bracket hint: {analysis.bracket.hint}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What changed? (optional)"
            maxLength={200}
            className="w-56 rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 text-sm placeholder:text-ink-400 focus:border-gold-500 focus:outline-none"
          />
          <Button variant="primary" onClick={() => void save()} disabled={!dirty || saving}>
            {saving ? "Saving…" : pendingSync ? "Retry save" : dirty ? "Save" : "Saved"}
          </Button>
          {dirty && (
            <Button
              variant="ghost"
              onClick={() => {
                touched.current = false;
                setContent(clone(deck.content));
                setName(deck.name);
                setPendingSync(false);
                setRestored(false);
                void deckStore.clearDraft(id);
              }}
            >
              Discard
            </Button>
          )}
        </div>
      </div>

      <Notices
        offline={offline}
        pendingSync={pendingSync}
        restored={restored && dirty}
        staleDraft={staleDraft}
        onUseDraft={() => {
          if (!staleDraft) return;
          touched.current = true;
          setContent(clone(staleDraft.content));
          setName(staleDraft.name);
          setNote(staleDraft.note);
          setStaleDraft(null);
        }}
        onDropDraft={() => {
          setStaleDraft(null);
          void deckStore.clearDraft(id);
        }}
      />

      <div className="mt-6 flex gap-1 border-b border-ink-800 text-sm">
        {(["cards", "history", "export"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-3 py-2 capitalize ${tab === t ? "border-gold-400 text-ink-50" : "border-transparent text-ink-400 hover:text-ink-50"}`}
          >
            {t === "history" ? `History (${deck.versions.length})` : t}
          </button>
        ))}
      </div>

      {tab === "cards" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0 space-y-6">
            <CardSearchBox onPick={addCard} options={{ commanderLegal: false }} />
            <Panel title="Commander">
              {content.commanders.length === 0 && (
                <p className="text-sm text-amber-300">No commander yet. Use "Make commander" on a legendary creature below.</p>
              )}
              <ul className="space-y-1">
                {content.commanders.map((c) => (
                  <CardRow key={c.oracle_id} card={c} index={index}>
                    <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => update((x) => moveToMain(x, c.oracle_id))}>
                      Move to deck
                    </Button>
                  </CardRow>
                ))}
              </ul>
            </Panel>
            <CardGroups content={content} index={index} setQty={setQty} makeCommander={(oid) => update((x) => moveToCommanders(x, oid))} />
          </div>
          <aside className="space-y-6">
            {analysis && (
              <>
                <Panel title="Mana curve">
                  <ManaCurve curve={analysis.stats.curve} />
                  <p className="mt-3 text-xs text-ink-400">
                    Average mana value {analysis.stats.averageManaValue.toFixed(2)} · {analysis.stats.lands} lands ·{" "}
                    {analysis.stats.nonLands} non-lands
                  </p>
                </Panel>
                <Panel title="Card types">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    {TYPE_ORDER.filter((t) => analysis.stats.types[t] > 0).map((t) => (
                      <div key={t} className="flex justify-between">
                        <dt className="text-ink-400">{t}</dt>
                        <dd className="tabular-nums">{analysis.stats.types[t]}</dd>
                      </div>
                    ))}
                  </dl>
                </Panel>
                <Panel title="Color pips">
                  <div className="flex flex-wrap gap-4 text-sm">
                    {(Object.entries(analysis.stats.pips) as [string, number][]).filter(([, n]) => n > 0).map(([col, n]) => (
                      <span key={col} className="inline-flex items-center gap-1">
                        <ManaCost cost={`{${col}}`} /> <span className="tabular-nums">{n}</span>
                      </span>
                    ))}
                  </div>
                </Panel>
                <Panel title={analysis.issues.length ? `Checks (${analysis.issues.length})` : "Checks"}>
                  {analysis.issues.length === 0 ? (
                    <p className="text-sm text-emerald-300">✓ Legal Commander deck.</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {analysis.issues.map((i, n) => (
                        <li key={n} className={i.level === "error" ? "text-red-300" : "text-amber-300"}>
                          {i.level === "error" ? "✕" : "!"} {i.message}
                        </li>
                      ))}
                    </ul>
                  )}
                  {analysis.bracket.gameChangers.length > 0 && (
                    <p className="mt-3 text-xs text-ink-400">Game Changers: {analysis.bracket.gameChangers.join(", ")}</p>
                  )}
                </Panel>
              </>
            )}
            <Button variant="danger" onClick={remove} className="w-full">
              Delete deck
            </Button>
          </aside>
        </div>
      )}

      {tab === "history" && (
        <History
          deck={deck}
          current={content}
          onRestore={(c) => {
            touched.current = true;
            setContent(clone(c));
            setTab("cards");
          }}
        />
      )}

      {tab === "export" && (
        <Panel className="mt-6" title="Export as text" actions={<Button onClick={() => navigator.clipboard.writeText(exportDeckText(content))}>Copy</Button>}>
          <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg bg-ink-950 p-4 font-mono text-sm text-ink-200">
            {exportDeckText(content)}
          </pre>
        </Panel>
      )}
    </div>
  );
}

function CardRow({ card, index, children }: { card: DeckCard; index: CardSearchIndex | null; children?: React.ReactNode }) {
  const hit = index?.get(card.oracle_id);
  return (
    <li className="group flex items-center justify-between gap-3 rounded-md px-2 py-1 hover:bg-ink-800">
      <CardHover oracleId={card.oracle_id} className="flex min-w-0 items-center gap-2 text-sm">
        <span className="w-6 shrink-0 text-right tabular-nums text-ink-400">{card.qty}</span>
        <Link to={`/cards/${card.oracle_id}`} className="truncate hover:text-gold-400">
          {card.name}
        </Link>
      </CardHover>
      <div className="flex shrink-0 items-center gap-2">
        {hit && <ManaCost cost={hit.mana_cost} size={14} />}
        <div className="flex items-center gap-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">{children}</div>
      </div>
    </li>
  );
}

function CardGroups({
  content,
  index,
  setQty,
  makeCommander,
}: {
  content: DeckContent;
  index: CardSearchIndex | null;
  setQty: (id: string, qty: number) => void;
  makeCommander: (id: string) => void;
}) {
  const groups = new Map<string, DeckCard[]>();
  for (const c of content.cards) {
    const hit = index?.get(c.oracle_id);
    const g = hit ? typeGroup(hit.type_line) : "Other";
    groups.set(g, [...(groups.get(g) ?? []), c]);
  }
  return (
    <div className="columns-1 gap-6 md:columns-2">
      {TYPE_ORDER.filter((t) => groups.has(t)).map((t) => {
        const list = groups.get(t)!.sort((a, b) => (index?.get(a.oracle_id)?.cmc ?? 0) - (index?.get(b.oracle_id)?.cmc ?? 0) || a.name.localeCompare(b.name));
        const n = list.reduce((s, c) => s + c.qty, 0);
        return (
          <section key={t} className="mb-6 break-inside-avoid">
            <h3 className="mb-1 px-2 text-xs font-medium uppercase tracking-wider text-ink-400">
              {t} ({n})
            </h3>
            <ul>
              {list.map((c) => {
                const hit = index?.get(c.oracle_id);
                return (
                  <CardRow key={c.oracle_id} card={c} index={index}>
                    {hit && hit.flags & FLAG_CAN_BE_COMMANDER && content.commanders.length < 2 ? (
                      <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => makeCommander(c.oracle_id)}>
                        Make commander
                      </Button>
                    ) : null}
                    <Button variant="ghost" className="!px-2 !py-1" aria-label={`Remove one ${c.name}`} onClick={() => setQty(c.oracle_id, c.qty - 1)}>
                      −
                    </Button>
                    <Button variant="ghost" className="!px-2 !py-1" aria-label={`Add one ${c.name}`} onClick={() => setQty(c.oracle_id, c.qty + 1)}>
                      +
                    </Button>
                  </CardRow>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function History({ deck, current, onRestore }: { deck: DeckDetail; current: DeckContent; onRestore: (c: DeckContent) => void }) {
  const [selected, setSelected] = useState<number | null>(deck.versions[1]?.version ?? null);
  const [diff, setDiff] = useState<{ lines: DeckDiffLine[]; content: DeckContent } | null>(null);

  useEffect(() => {
    if (selected === null) return;
    // Compare the selected version with the one after it (what changed in that save).
    const next = deck.versions.find((v) => v.version === selected + 1);
    Promise.all([
      api.deckVersion(deck.id, selected),
      next ? api.deckVersion(deck.id, next.version) : Promise.resolve(null),
    ]).then(([a, b]) => {
      setDiff({ lines: b ? diffDecks(a.content, b.content) : [], content: a.content });
    });
  }, [selected, deck]);

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
      <ul className="space-y-1">
        {deck.versions.map((v) => (
          <li key={v.version}>
            <button
              onClick={() => setSelected(v.version)}
              className={`w-full rounded-lg px-3 py-2 text-left text-sm ${selected === v.version ? "bg-ink-800" : "hover:bg-ink-900"}`}
            >
              <div className="flex justify-between">
                <span className="font-medium">v{v.version}{v.version === deck.version ? " (current)" : ""}</span>
                <span className="text-xs text-ink-400">{new Date(v.created_at).toLocaleString()}</span>
              </div>
              <p className="truncate text-ink-400">{v.note} · {v.card_count} cards</p>
            </button>
          </li>
        ))}
      </ul>
      <div>
        {selected === null && <p className="text-sm text-ink-400">Only one version so far.</p>}
        {selected !== null && diff && (
          <Panel
            title={`Changes made after v${selected}`}
            actions={
              selected !== deck.version ? (
                <Button onClick={() => onRestore(diff.content)} disabled={JSON.stringify(diff.content) === JSON.stringify(current)}>
                  Restore v{selected}
                </Button>
              ) : null
            }
          >
            {selected === deck.version ? (
              <p className="text-sm text-ink-400">This is the current version.</p>
            ) : diff.lines.length === 0 ? (
              <p className="text-sm text-ink-400">No card changes.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {diff.lines.map((l) => (
                  <li key={l.oracle_id} className={l.after > l.before ? "text-emerald-300" : "text-red-300"}>
                    {l.after > l.before ? "+" : "−"}
                    {Math.abs(l.after - l.before)} {l.name}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-xs text-ink-400">Restoring loads that version into the editor; save to keep it as a new version.</p>
          </Panel>
        )}
      </div>
    </div>
  );
}

function Notices({
  offline,
  pendingSync,
  restored,
  staleDraft,
  onUseDraft,
  onDropDraft,
}: {
  offline: boolean;
  pendingSync: boolean;
  restored: boolean;
  staleDraft: DeckDraft | null;
  onUseDraft: () => void;
  onDropDraft: () => void;
}) {
  const box = "mt-4 rounded-lg border px-3 py-2 text-sm";
  return (
    <>
      {pendingSync ? (
        <p className={`${box} border-amber-800/60 bg-amber-950/40 text-amber-200`}>
          You're offline. Your changes are kept on this device and will be saved when you're back online.
        </p>
      ) : offline ? (
        <p className={`${box} border-amber-800/60 bg-amber-950/40 text-amber-200`}>Offline: showing the copy saved on this device.</p>
      ) : null}
      {restored && !pendingSync && (
        <p className={`${box} border-ink-700 bg-ink-900 text-ink-200`}>Restored unsaved changes from your last visit.</p>
      )}
      {staleDraft && (
        <div className={`${box} flex flex-wrap items-center gap-3 border-amber-800/60 bg-amber-950/40 text-amber-200`}>
          <span>
            You have unsaved changes from {new Date(staleDraft.savedAt).toLocaleString()}, made on an older version of this deck.
          </span>
          <Button className="!py-1" onClick={onUseDraft}>
            Load them
          </Button>
          <Button className="!py-1" variant="ghost" onClick={onDropDraft}>
            Discard
          </Button>
        </div>
      )}
    </>
  );
}
