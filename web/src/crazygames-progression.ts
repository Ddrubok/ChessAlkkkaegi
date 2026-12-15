import type { CardId, UpgradeCard } from "./cards";
import { cardText, cardValueText, compactCardEffects, playerLanguage } from "./crazygames-player-copy.ts";

/** before/after are effective card bonus fractions, not final physical values. */
export interface CardPreview {
  before?: number;
  after?: number;
  pawnsLost?: number;
  /** Final values from the actual next board, including caps and other bonuses. */
  appliedValues?: readonly { piece: string; stat: string; before: number; after: number; unit?: string }[];
}

export interface CardPresentation {
  icon: string;
  effect: string;
  compactEffect: string | null;
  tradeoff: string | null;
  bonusChange: string | null;
  appliedValues: readonly string[];
  scope: string;
  detailTitle: string | null;
  detail: string | null;
  grade: string | null;
  noEffect: boolean;
}

const icons: Record<CardId, string> = {
  size: "↔", weight: " ", force: "➚", giantPawn: "♟", proneStart: "♝",
};
const percent = (value: number): string => `+${Math.round(value * 100)}%`;

/** Only supplied board values are labelled actual; bonus fractions remain card bonuses. */
export function presentCard(card: UpgradeCard, language: string, preview?: CardPreview): CardPresentation {
  const lang = playerLanguage(language);
  const copy = cardText[lang];
  const grade = card.category === "general" ? card.name.split(" · ")[1] ?? null : null;
  const before = preview?.before ?? card.cardBonusBefore;
  const after = preview?.after ?? card.cardBonusAfter;
  const bonusChange = Number.isFinite(before) && Number.isFinite(after)
    ? `${percent(before!)} → ${percent(after!)}` : null;
  const formatValue = (value: number) => Number(value.toPrecision(4)).toString();
  const groups = new Map<string, { pieces: string[]; value: NonNullable<CardPreview["appliedValues"]>[number] }>();
  for (const value of preview?.appliedValues ?? []) {
    if (!Number.isFinite(value.before) || !Number.isFinite(value.after)) continue;
    const key = `${value.stat}:${value.before}:${value.after}:${value.unit ?? ""}`;
    const group = groups.get(key);
    if (group) group.pieces.push(value.piece);
    else groups.set(key, { pieces: [value.piece], value });
  }
  const appliedValues = [...groups.values()]
    .map(({ pieces, value }) => ({ ...value, piece: pieces.length > 2 ? copy.pieceTypes(pieces.length) : pieces.join(" / ") }))
    .map(value => `${value.piece} ${value.stat}: ${formatValue(value.before)}${value.unit ?? ""} → ${formatValue(value.after)}${value.unit ?? ""}`);
  const noEffect = card.category === "general" &&
    ((preview?.appliedValues?.length ?? 0) > 0
      ? preview!.appliedValues!.every(value => Math.abs(value.after - value.before) < 1e-9)
      : before !== undefined && after !== undefined && Math.abs(after - before) < 1e-9);
  // A pawn's initial speed scales linearly with power. Do not apply this to the Knight's jump.
  const pawn = card.id === "force" && preview?.appliedValues?.find(value => value.piece === copy.pieces.Pawn);
  const sameSpeed = pawn && pawn.before > 0 && pawn.after > pawn.before
    ? `${cardValueText[lang].pawnPull} 50% → ≈${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(50 * pawn.before / pawn.after)}%`
    : null;
  const measuredDetail = [
    ...(sameSpeed ? [sameSpeed] : []),
    ...appliedValues,
    ...(bonusChange ? [`${cardValueText[lang].bonus}: ${bonusChange}`] : []),
  ];
  const detailTitle = card.id === "giantPawn" ? copy.titlePawns : card.id === "proneStart" ? copy.titleProne
    : cardValueText[lang].title;
  const detail = card.id === "giantPawn" ? copy.detailPawns : card.id === "proneStart" ? copy.detailProne
    : measuredDetail.length ? measuredDetail.join("\n") : null;
  return {
    icon: icons[card.id], effect: copy.effect[card.id],
    compactEffect: card.id === "size" || card.id === "weight" || card.id === "force" ? compactCardEffects[lang][card.id] : null,
    tradeoff: card.id === "giantPawn"
      ? preview?.pawnsLost !== undefined ? copy.pawnCount(preview.pawnsLost) : copy.tradeoff.giantPawn
      : card.id === "size" || card.id === "weight" ? copy.tradeoff[card.id] : null,
    bonusChange, appliedValues,
    scope: card.id === "giantPawn" ? copy.scopePawns : copy.scopePieces,
    detailTitle, detail, grade, noEffect,
  };
}
