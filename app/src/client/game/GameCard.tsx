import type { CardView } from "@cp/shared";
import { useCard } from "../cardCache";
import { CardHover } from "../components/CardPreview";

export const CARD_RATIO = 680 / 488;

/** A card on the table. Hidden cards show a plain back (no official card back art). */
export function GameCard({
  card,
  width,
  selected,
  onClick,
  onDoubleClick,
  draggable,
  dim,
}: {
  card: CardView;
  width: number;
  selected?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  onDoubleClick?: () => void;
  draggable?: boolean;
  dim?: boolean;
}) {
  const info = useCard(card.hidden || !card.oracle_id ? null : card.oracle_id);
  const height = width * CARD_RATIO;
  const img = card.hidden ? undefined : card.face === 1 && info?.back_image_normal ? info.back_image_normal : info?.image_normal;
  const counters = Object.entries(card.counters);
  const showFaceDown = card.faceDown;
  const body = (
    <div
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/x-iid", card.iid);
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      className={`relative shrink-0 select-none transition-transform duration-150 ${card.tapped ? "rotate-90" : ""} ${dim ? "opacity-60" : ""}`}
      style={{ width, height, marginInline: card.tapped ? (height - width) / 2 : 0 }}
      title={card.hidden ? undefined : card.name}
    >
      {card.hidden ? (
        <div className="h-full w-full rounded-[var(--radius-card)] border border-ink-600 bg-[repeating-linear-gradient(45deg,#232835,#232835_6px,#1b1f2a_6px,#1b1f2a_12px)]" />
      ) : img ? (
        <img
          src={img}
          alt={card.name}
          draggable={false}
          className={`h-full w-full rounded-[var(--radius-card)] shadow-md ${showFaceDown ? "opacity-50 grayscale" : ""}`}
          loading="lazy"
        />
      ) : (
        <div className="flex h-full w-full flex-col justify-between overflow-hidden rounded-[var(--radius-card)] border border-ink-600 bg-ink-800 p-1.5 text-[10px] leading-tight text-ink-50">
          <span className="font-medium">{card.name}</span>
          {card.token && <span className="text-ink-400">Token</span>}
          {card.pt && <span className="self-end font-semibold">{card.pt}</span>}
        </div>
      )}
      {showFaceDown && !card.hidden && (
        <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 bg-ink-950/80 text-center text-[9px] uppercase tracking-wide text-ink-200">Face down</span>
      )}
      {selected && <div className="pointer-events-none absolute inset-0 rounded-[var(--radius-card)] ring-2 ring-gold-400" />}
      {counters.length > 0 && (
        <div className="absolute -bottom-1 left-1/2 flex -translate-x-1/2 gap-0.5">
          {counters.map(([k, n]) => (
            <span key={k} className="rounded-full bg-ink-950/90 px-1.5 text-[10px] font-semibold text-gold-400 ring-1 ring-gold-500/60" title={`${n} ${k}`}>
              {k === "+1/+1" ? `+${n}` : k === "-1/-1" ? `−${n}` : `${n} ${k.slice(0, 4)}`}
            </span>
          ))}
        </div>
      )}
      {card.token && img && <span className="absolute left-1 top-1 rounded bg-ink-950/80 px-1 text-[9px] text-ink-200">Token</span>}
    </div>
  );
  if (card.hidden || !card.oracle_id) return body;
  return <CardHover oracleId={card.oracle_id}>{body}</CardHover>;
}
