import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCard } from "../cardCache";

/**
 * Shows a large card image next to the pointer while hovering (E7-3 style zoom).
 * Images are never cropped (Scryfall terms).
 */
export function CardHover({ oracleId, children, className }: { oracleId: string; children: ReactNode; className?: string }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  return (
    <span
      className={className}
      onMouseMove={(e) => setPos({ x: e.clientX, y: e.clientY })}
      onMouseLeave={() => setPos(null)}
    >
      {children}
      {pos && createPortal(<FloatingCard oracleId={oracleId} x={pos.x} y={pos.y} />, document.body)}
    </span>
  );
}

function FloatingCard({ oracleId, x, y }: { oracleId: string; x: number; y: number }) {
  const card = useCard(oracleId);
  if (!card?.image_normal) return null;
  const w = 250;
  const h = (w * 680) / 488;
  const left = x + 24 + w > window.innerWidth ? x - w - 24 : x + 24;
  const top = Math.min(Math.max(8, y - h / 2), window.innerHeight - h - 8);
  return (
    <img
      src={card.image_normal}
      alt={card.name}
      className="pointer-events-none fixed z-50 rounded-[var(--radius-card)] shadow-2xl"
      style={{ left, top, width: w, height: h }}
    />
  );
}
