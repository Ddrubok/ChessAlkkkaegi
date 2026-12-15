import type { RunCardState } from "./cards";
import { PIECE_TYPES, type PieceType } from "./config";
import { I18nManager, type LanguageCode } from "./i18n";
import { PLATFORM } from "./platform";
import { uiText } from "./ui-text";

type Shot = { stage: number; piece: PieceType; power: number; ownOut: number; enemyOut: number };
export interface RunRecap {
  id: string;
  best: number;
  previous: number;
  shot?: Shot;
}

// Device-local statistics are independent of the checkpoint, rewards and unlocks.
const key = (owner: string | null) => `ca_recap_v1:${PLATFORM.id}:${owner === null ? "guest" : "user:" + owner}`;
const count = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
export function readRecap(id: string, owner: string | null): RunRecap {
  const fresh = { id, previous: 0, best: 0 };
  try {
    const saved: RunRecap = JSON.parse(localStorage.getItem(key(owner)) ?? "null");
    if (!saved || !count(saved.best, 10)) return fresh;
    if (saved.id !== id) return { id, previous: saved.best, best: saved.best };
    const { shot } = saved;
    const valid = shot && PIECE_TYPES.includes(shot.piece) && shot.stage > 0 && count(shot.stage, saved.best)
      && Number.isFinite(shot.power) && shot.power >= 0 && shot.power <= 1.5
      && count(shot.ownOut, 16) && shot.enemyOut > 0 && count(shot.enemyOut, 16);
    return { id, best: saved.best, previous: count(saved.previous, saved.best) ? saved.previous : 0,
      shot: valid ? shot : undefined };
  } catch { return fresh; }
}

export function recordStage(recap: RunRecap, owner: string | null, stage: number, shot?: Shot): void {
  if (shot) {
    if (shot.enemyOut >= 1 && (!recap.shot || shot.enemyOut > recap.shot.enemyOut ||
        (shot.enemyOut === recap.shot.enemyOut && shot.ownOut < recap.shot.ownOut))) recap.shot = shot;
    else if (stage <= recap.best) return;
  }
  recap.best = Math.max(recap.best, stage);
  try { localStorage.setItem(key(owner), JSON.stringify(recap)); } catch { /* Kept for this session. */ }
}

// Reached stage, earlier runs on this device, strongest human shot, opponents out, active cards.
const labels: Record<LanguageCode, [string, string, string, string, string]> = {
  ko: ["도달 단계", "이전 최고", "최고의 한 수", "상대 장외", "이번 강화"],
  en: ["Stage reached", "Previous best", "Best shot", "Rivals out", "Upgrades"],
  ja: ["到達ステージ", "過去最高", "ベストショット", "相手の場外", "今回の強化"],
  "zh-CN": ["到达关卡", "此前最佳", "最佳一击", "击出对方棋子", "本轮强化"],
  de: ["Erreichte Stufe", "Bisheriger Rekord", "Bester Stoß", "Gegner im Aus", "Upgrades"],
  fr: ["Niveau atteint", "Record précédent", "Meilleur tir", "Pièces adverses sorties", "Améliorations"],
  es: ["Nivel alcanzado", "Récord anterior", "Mejor tiro", "Rivales fuera", "Mejoras"],
  ru: ["Уровень", "Прошлый рекорд", "Лучший удар", "Выбито фигур", "Улучшения"],
  "pt-BR": ["Fase alcançada", "Recorde anterior", "Melhor jogada", "Rivais fora", "Melhorias"],
};

export function appendRecap(container: HTMLElement, stage: number, cards: RunCardState, recap: RunRecap,
  last?: { winner: "black" | "draw"; byAI?: boolean; ownOut: number }): void {
  const [reached, previous, top, out, upgrades] = labels[I18nManager.getLanguage()];
  const block = document.createElement("div");
  block.className = "run-recap";
  const row = (label: string, value: string) => {
    const line = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = label;
    const detail = document.createElement("span");
    detail.textContent = value;
    line.append(title, detail);
    block.append(line);
  };
  if (last && last.ownOut > 0 && last.byAI !== undefined) {
    const tip = document.createElement("p");
    tip.className = "retry-advice";
    tip.textContent = uiText(last.winner === "draw" ? "retryDraw" : last.byAI ? "retryDefense" : "retrySelf");
    block.append(tip);
  }
  row(reached, `${stage}/10` + (recap.previous ? `  (${previous} ${recap.previous})` : ""));
  const shot = recap.shot;
  if (shot) {
    const power = new Intl.NumberFormat(I18nManager.getLanguage(), { style: "percent", maximumFractionDigits: 1 }).format(shot.power);
    const piece = I18nManager.t(`lobby.piece_${shot.piece.toLowerCase()}`);
    const trade = shot.ownOut ? ` / ${uiText("seatSelf")} −${shot.ownOut}` : "";
    row(top, `${I18nManager.t("lobby.stage_label", { stage: shot.stage })} ${piece} ${power} · ${out} ${shot.enemyOut}${trade}`);
  }
  const picked = (["size", "weight", "force", "giantPawn", "proneStart"] as const).flatMap(id => {
    const name = I18nManager.t(`cards.${id}_name`);
    if (id === "giantPawn" || id === "proneStart") return cards[id] ? [name] : [];
    const grade = cards[`${id}Grade`];
    return grade ? [`${name} ${grade}`] : [];
  });
  if (picked.length) row(upgrades, picked.join(" + "));
  container.prepend(block);
}
