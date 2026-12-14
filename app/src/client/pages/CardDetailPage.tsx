import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { cardImage, type CardDetailResponse, type CardFace } from "@cp/shared";
import { api } from "../api";
import { ManaCost, OracleText } from "../components/ManaCost";
import { ColorIdentity } from "../components/ColorIdentity";
import { Skeleton } from "../components/ui";

const LEGALITY_STYLE: Record<string, string> = {
  legal: "bg-emerald-900/50 text-emerald-200",
  banned: "bg-red-900/50 text-red-200",
  restricted: "bg-amber-900/50 text-amber-200",
  not_legal: "bg-ink-800 text-ink-400",
};

export function CardDetailPage() {
  const { oracleId = "" } = useParams();
  const [data, setData] = useState<CardDetailResponse | null>(null);
  const [error, setError] = useState(false);
  const [faceIndex, setFaceIndex] = useState(0);

  useEffect(() => {
    setData(null);
    setError(false);
    setFaceIndex(0);
    api.card(oracleId).then(setData).catch(() => setError(true));
  }, [oracleId]);

  if (error) return <p className="text-ink-400">Card not found. <Link className="underline" to="/cards">Back to search</Link></p>;
  if (!data)
    return (
      <div role="status" className="grid gap-8 md:grid-cols-[minmax(0,360px)_1fr]">
        <span className="sr-only">Loading card…</span>
        <Skeleton className="aspect-[488/680] w-full" />
        <div className="space-y-3">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );

  const { card, rulings } = data;
  // Faces with their own images (transform, MDFC) can be flipped; split/adventure share one image.
  const faceImages = card.card_faces?.filter((f) => f.image_uris?.normal) ?? [];
  const image = faceImages.length > 1 ? faceImages[faceIndex]?.image_uris?.large ?? faceImages[faceIndex]?.image_uris?.normal : cardImage(card, "large");
  const faces: CardFace[] = card.card_faces ?? [
    {
      name: card.name,
      mana_cost: card.mana_cost,
      type_line: card.type_line,
      oracle_text: card.oracle_text,
      power: card.power,
      toughness: card.toughness,
      loyalty: card.loyalty,
      defense: card.defense,
    },
  ];

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,360px)_1fr]">
      <div>
        {image ? (
          <img src={image} alt={card.name} width={488} height={680} decoding="async" className="aspect-[488/680] h-auto w-full rounded-[var(--radius-card)] bg-ink-800 shadow-2xl" />
        ) : (
          <div className="grid aspect-[488/680] w-full place-items-center rounded-[var(--radius-card)] bg-ink-800 p-6 text-center text-ink-400">
            No image available
          </div>
        )}
        {faceImages.length > 1 && (
          <button
            onClick={() => setFaceIndex((i) => (i + 1) % faceImages.length)}
            className="mt-3 w-full rounded-lg border border-ink-700 py-2 text-sm text-ink-200 hover:border-gold-500"
          >
            Flip card
          </button>
        )}
        <p className="mt-3 text-xs text-ink-400">
          {card.artist && <>Illustrated by {card.artist} · </>}
          {card.set_name} ({card.set_code.toUpperCase()}) ·{" "}
          <a className="underline hover:text-ink-200" href={card.scryfall_uri} target="_blank" rel="noreferrer">
            View on Scryfall
          </a>
        </p>
      </div>

      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">{card.name}</h1>
          <ColorIdentity colors={card.color_identity} />
        </div>
        <div className="mt-6 space-y-6">
          {faces.map((f, i) => (
            <section key={i} className="rounded-xl border border-ink-800 bg-ink-900 p-5">
              <div className="flex items-start justify-between gap-4">
                <h2 className="font-medium">{f.name}</h2>
                <ManaCost cost={f.mana_cost} />
              </div>
              <p className="mt-1 text-sm text-ink-400">{f.type_line}</p>
              {f.oracle_text && <div className="mt-4 text-sm text-ink-200"><OracleText text={f.oracle_text} /></div>}
              {(f.power || f.loyalty || f.defense) && (
                <p className="mt-4 text-sm font-medium text-ink-200">
                  {f.power ? `${f.power}/${f.toughness}` : f.loyalty ? `Loyalty ${f.loyalty}` : `Defense ${f.defense}`}
                </p>
              )}
            </section>
          ))}
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div><dt className="text-ink-400">Mana value</dt><dd>{card.cmc}</dd></div>
          <div>
            <dt className="text-ink-400">Commander</dt>
            <dd>
              <span className={`rounded px-2 py-0.5 text-xs ${LEGALITY_STYLE[card.commander_legality] ?? LEGALITY_STYLE.not_legal}`}>
                {card.commander_legality.replace("_", " ")}
              </span>
            </dd>
          </div>
          {card.game_changer !== null && <div><dt className="text-ink-400">Game Changer</dt><dd>{card.game_changer ? "Yes" : "No"}</dd></div>}
        </dl>

        <section className="mt-8">
          <h2 className="font-medium">Rulings</h2>
          {rulings.length === 0 ? (
            <p className="mt-2 text-sm text-ink-400">No rulings for this card.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {rulings.map((r, i) => (
                <li key={i} className="border-l-2 border-ink-700 pl-4 text-sm text-ink-200">
                  <OracleText text={r.comment} />
                  <p className="mt-1 text-xs text-ink-400">{r.published_at} · {r.source === "wotc" ? "Wizards of the Coast" : "Scryfall"}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
