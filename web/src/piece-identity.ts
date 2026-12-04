import type { PieceType } from "./config";
import type { GameMode } from "./game-mode";
import { I18nManager } from "./i18n";
import { identityText } from "./crazygames-player-copy";
import { pieceLabel } from "./piece-stat-text";

export function pieceIdentityCopy(type: PieceType, mode: GameMode, spin: boolean, kingUsed: boolean, promotionEnabled = true) {
  const copy = identityText[I18nManager.getLanguage()];
  const condition = (cap: number, feature: string) => `${copy.max(cap)} · ${feature}`;
  switch (type) {
    case "Rook": return { condition: condition(spin ? 100 : 150, spin ? copy.spin : copy.central), detail: copy.rook };
    case "Queen": return { condition: condition(150, copy.spinRicochet), detail: copy.queen };
    case "Bishop": return { condition: condition(100, copy.spinRicochet), detail: copy.bishop };
    case "Knight": return { condition: `${copy.jump} · ${copy.max(100)}`, detail: copy.knight };
    case "Pawn": {
      const canPromote = mode !== "online" && mode !== "puzzle" && promotionEnabled;
      return { condition: condition(100, canPromote ? copy.promotion : copy.noPromotion), detail: canPromote ? copy.pawnPromotion : copy.pawnNoPromotion };
    }
    case "King": return {
      condition: condition(100, mode === "online" || mode === "puzzle" ? copy.noSpecial : kingUsed ? copy.usedSpecial : copy.readySpecial),
      detail: copy.king,
    };
  }
}

export function createPieceIdentity(parent: HTMLElement) {
  const element = document.createElement("details");
  element.className = "piece-identity";
  element.hidden = true;
  const summary = document.createElement("summary");
  const title = document.createElement("strong");
  const condition = document.createElement("span");
  const detail = document.createElement("p");
  summary.append(title, condition);
  element.append(summary, detail);
  parent.append(element);
  let previous = "";
  return {
    element,
    update(type: PieceType | null, mode: GameMode, spin: boolean, kingUsed: boolean, promotionEnabled = true) {
      element.hidden = type === null;
      if (type === null) { previous = ""; element.open = false; return; }
      const key = `${type}:${mode}:${spin}:${kingUsed}:${promotionEnabled}:${I18nManager.currentLang}`;
      if (key === previous) return;
      element.open = false;
      previous = key;
      const copy = pieceIdentityCopy(type, mode, spin, kingUsed, promotionEnabled);
      title.textContent = pieceLabel(type);
      condition.textContent = copy.condition;
      detail.textContent = copy.detail;
    },
  };
}
