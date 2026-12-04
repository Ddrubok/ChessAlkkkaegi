import { I18nManager, type LanguageCode } from "./i18n";
import { PLATFORM } from "./platform";

type Store = Pick<Storage, "getItem" | "setItem">;
export type StageOneSurvivorsBest = 1 | 2 | 3;

// This browser's personal best only. It is deliberately outside PROGRESS_KEYS
// so it cannot affect points, rewards, or account progress synchronization.
export function stageOneSurvivorsKey(owner: string | null, platform: string = PLATFORM.id): string {
  return `ca_solo_stage1_survivors_v1:${encodeURIComponent(platform)}:${owner === null ? "guest" : `account:${encodeURIComponent(owner)}`}`;
}

function localStore(): Store | null {
  try { return globalThis.localStorage; } catch { return null; }
}

function bestValue(raw: string | null): StageOneSurvivorsBest | null {
  return raw === "1" || raw === "2" || raw === "3" ? Number(raw) as StageOneSurvivorsBest : null;
}

function readBest(owner: string | null, storage: Store | null, platform: string): { best: StageOneSurvivorsBest | null; readable: boolean } {
  if (!storage || (owner !== null && !owner) || !platform) return { best: null, readable: false };
  try { return { best: bestValue(storage.getItem(stageOneSurvivorsKey(owner, platform))), readable: true }; }
  catch { return { best: null, readable: false }; }
}

export function getStageOneSurvivorsBest(
  owner: string | null,
  storage: Store | null = localStore(),
  platform: string = PLATFORM.id,
): StageOneSurvivorsBest | null {
  return readBest(owner, storage, platform).best;
}

/** Call only after a Stage 1 victory, with the surviving white-piece count. */
export function recordStageOneSurvivorsBest(
  owner: string | null,
  remainingWhite: number,
  storage: Store | null = localStore(),
  platform: string = PLATFORM.id,
): StageOneSurvivorsBest | null {
  if (!Number.isInteger(remainingWhite) || remainingWhite < 1 || remainingWhite > 3) return getStageOneSurvivorsBest(owner, storage, platform);
  const { best: previous, readable } = readBest(owner, storage, platform);
  if (!readable) return previous;
  if (previous !== null && previous >= remainingWhite) return previous;
  if (!storage) return previous;
  try {
    storage.setItem(stageOneSurvivorsKey(owner, platform), String(remainingWhite));
    return remainingWhite as StageOneSurvivorsBest;
  } catch { return previous; }
}

type Copy = { best: (best: number) => string; next: (target: number) => string; perfect: string };
const COPY: Record<LanguageCode, Copy> = {
  ko: { best: n => `1단계 최고 기록: 흰 말 ${n}/3개 생존.`, next: n => `다음 도전: 흰 말 ${n}개를 남기고 승리!`, perfect: "완벽 달성! 흰 말 3개 모두 생존했습니다." },
  en: { best: n => `Stage 1 best: ${n}/3 white pieces survived.`, next: n => `Next challenge: win with ${n} white pieces left!`, perfect: "Perfect! All 3 white pieces survived." },
  ja: { best: n => `ステージ1の最高記録：白の駒${n}/3個が生存。`, next: n => `次の目標：白の駒を${n}個残して勝利！`, perfect: "パーフェクト！白の駒3個がすべて生存しました。" },
  "zh-CN": { best: n => `第1关最佳纪录：${n}/3枚白棋存活。`, next: n => `下一目标：留下${n}枚白棋并获胜！`, perfect: "完美达成！3枚白棋全部存活。" },
  de: { best: n => `Bestwert in Stufe 1: ${n}/3 weiße Figuren übrig.`, next: n => `Nächstes Ziel: Siege mit ${n} weißen Figuren!`, perfect: "Perfekt! Alle 3 weißen Figuren sind übrig." },
  fr: { best: n => `Record à l'étape 1 : ${n}/3 pièces blanches restantes.`, next: n => `Prochain défi : gagner avec ${n} pièces blanches !`, perfect: "Parfait ! Les 3 pièces blanches ont survécu." },
  es: { best: n => `Mejor marca en la etapa 1: ${n}/3 piezas blancas restantes.`, next: n => `Siguiente reto: ¡gana con ${n} piezas blancas!`, perfect: "¡Perfecto! Sobrevivieron las 3 piezas blancas." },
  ru: { best: n => `Рекорд этапа 1: осталось ${n} из 3 белых фигур.`, next: n => `Следующая цель: победить с ${n} белыми фигурами!`, perfect: "Идеально! Все 3 белые фигуры сохранились." },
  "pt-BR": { best: n => `Melhor marca na fase 1: ${n}/3 peças brancas restantes.`, next: n => `Próximo desafio: vença com ${n} peças brancas!`, perfect: "Perfeito! As 3 peças brancas sobreviveram." },
};

export function formatStageOneSurvivorsGoal(
  best: StageOneSurvivorsBest | null,
  language: LanguageCode = I18nManager.getLanguage(),
): string | null {
  if (best !== 1 && best !== 2 && best !== 3) return null;
  const copy = COPY[language];
  return `${copy.best(best)} ${best === 3 ? copy.perfect : copy.next(best + 1)}`;
}
