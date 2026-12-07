import type { RunCardState } from "./cards";
import type { StageRunPointState } from "./meta";
import { I18nManager } from "./i18n";
import { reportPortalStorageUnavailable } from "./portal-browser-guards";
import { PLATFORM } from "./platform";
import { crazyGamesAccountPrivacy, soloText } from "./crazygames-player-copy";

// This browser's stage-boundary checkpoint. Account snapshots and old progress
// keys stay untouched; cards are not advertised as cross-device cloud saves.
export interface SoloCheckpoint {
  stage: number;
  metaPoints: number;
  cards: RunCardState;
  points: StageRunPointState;
}
interface SoloState { intro: "complete" | "skipped" | null; run: SoloCheckpoint | null }
type Store = Pick<Storage, "getItem" | "setItem">;
const key = (owner: string | null) => `${PLATFORM.id === "itch" ? "ca_itch_opening_v2" : "ca_cg_opening_v2"}:${owner ?? "guest"}`;

export function readSoloState(owner: string | null, storage: Store = localStorage): SoloState {
  const empty: SoloState = { intro: null, run: null };
  try {
    const raw = storage.getItem(key(owner));
    if (!raw) return empty;
    const value = JSON.parse(raw);
    if (!value || ![null, "complete", "skipped"].includes(value.intro)) return empty;
    const run = value.run;
    if (run !== null) {
      const c = run?.cards, p = run?.points;
      if (!Number.isInteger(run?.stage) || run.stage < 1 || run.stage > 10 || !Number.isFinite(run.metaPoints) || run.metaPoints < 0 || !c || !p ||
        ![c.sizeGrade, c.weightGrade, c.forceGrade].every(n => Number.isInteger(n) && n >= 0 && n <= 5) ||
        typeof c.giantPawn !== "boolean" || typeof c.proneStart !== "boolean" ||
        !Number.isInteger(c.picksSoFar) || c.picksSoFar < 0 || c.picksSoFar !== run.stage - (p.startedAtStage ?? 1) ||
        c.sizeGrade + c.weightGrade + c.forceGrade + Number(c.giantPawn) + Number(c.proneStart) !== c.picksSoFar ||
        !Number.isInteger(p.lastClearedStage) || p.lastClearedStage !== run.stage - 1 ||
        !Number.isInteger(p.startedAtStage ?? 1) || (p.startedAtStage ?? 1) < 1 || (p.startedAtStage ?? 1) > run.stage) return { intro: value.intro, run: null };
    }
    return { intro: value.intro, run };
  } catch (error) {
    if (!(error instanceof SyntaxError)) reportPortalStorageUnavailable();
    return empty;
  }
}

export function writeSoloIntro(owner: string | null, intro: "complete" | "skipped", storage: Store = localStorage): void {
  try { storage.setItem(key(owner), JSON.stringify({ ...readSoloState(owner, storage), intro })); }
  catch { reportPortalStorageUnavailable(); }
}

export function writeSoloCheckpoint(owner: string | null, run: SoloCheckpoint | null, storage: Store = localStorage): void {
  try { storage.setItem(key(owner), JSON.stringify({ ...readSoloState(owner, storage), run })); }
  catch { reportPortalStorageUnavailable(); }
}

export const soloCopy = () => {
  const language = I18nManager.getLanguage();
  const copy = soloText[language];
  return PLATFORM.id === "itch" ? copy : { ...copy, privacy: crazyGamesAccountPrivacy[language] };
};
