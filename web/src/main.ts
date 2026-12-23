import { PLATFORM } from "./platform";
import { installUiNavigation } from "./ui-navigation";
import { readSoloState, writeSoloCheckpoint, soloCopy } from "./crazygames-solo";
import { clearWebCheckpoint, createSoloRun, readSoloRun, saveSoloRun, replaceInvalidSoloRun, recordSoloRunResult, getSoloRunOfferCard, chooseSoloRunCard,
  retrySoloRun, readySoloRun, acknowledgeSoloCardHint, acknowledgeSoloRetryPowerReminder, endSoloRun, finishSoloRun, soloRunPayout, type SoloHumanShot, type SoloRun } from "./solo-run";
import { soloRunText } from "./solo-run-copy";
import { appendRecap, readRecap, recordStage } from "./run-recap";
import { showSoloRunState, confirmSoloRunEnd } from "./solo-run-ui";
import { claimSoloRunTab } from "./solo-run-lock";
import { androidRunStore } from "./android-run-store";
import { Capacitor } from "@capacitor/core";
import { portalStoragePersistent, reportPortalStorageUnavailable, retryPortalWrites, useTemporaryPortalStorage } from "./portal-browser-guards";
import "./crazygames-opening.css";
import "./solo-run.css";
import { marketingRuntime } from "./marketing-runtime";
import { showPlayConsent } from "./play-consent";
import { createStagePlaytest } from "./stage-playtest";
import { gameplay, isAdActive, loadingFinished, setBeforeAd } from "./poki-sdk";
import { CLASSIC_MAX_LAUNCH_SPEED, CLASSIC_KNIGHT_MAX_LAUNCH_SPEED, getMaxLaunchSpeed, type PieceType } from "./config";
import { backFromDialog, installAndroidBackHandler } from "./android-back";
import { createWeeklyChallengeHud } from "./weekly-challenge-hud";
import { updateQuestSummaries } from "./quest-ui";
import { createBannerMatch, settleBannerMatch, finishBannerMatch, type BannerMatch } from "./banner-match";
import { readOpponentCosmetics } from "./banner-profile";
import { getPlayerBannerTheme } from "./banner-theme";
import { createPlayerBanners } from "./player-banner";
import { uiText } from "./ui-text";
import { createPieceIdentity } from "./piece-identity";
import "./piece-identity.css";
import "./style.css";
import "./lobby.css";
import "./hotseat-map-menu.css";
import { DEFAULT_HOTSEAT_MAP_ID, getHotseatMap } from "./maps/map-catalog";
import { disposeHotseatMap, getHotseatMapDefinition, installHotseatMap } from "./maps/hotseat-map-runtime";
import "./progress.css";
import "./mastery-ui.css";
import "./quest-ui.css";
import "./weekly-challenge-ui.css";
import { progressStorage } from "./progress-storage";
import { questStorage } from "./quest-storage";
import { createQuestId, makePieceLaunchEvent, makePuzzleClearEvent, makePveWinEvent, makePvpWinEvent } from "./quest-events";
import { isQuestPieceType, isQuestPuzzleId } from "./quest-model";
import { appendQuestResult, captureQuestResultBaseline, openQuestBook, type QuestResultBaseline } from "./quest-ui";
import { weeklyChallengeStorage } from "./weekly-challenge-storage";
import { appendWeeklyChallengeResult, appendWeeklyRecoveryControls, openWeeklyChallenge, updateWeeklyChallengeSummaries, weeklyChallengeCopy, type WeeklyChallengeUiActions } from "./weekly-challenge-ui";
import { countWeeklySettledTurn, finishWeeklyStage, matchesWeeklyFinish, pickWeeklyCard, type PendingWeeklyResult } from "./weekly-challenge-run";
import type { WeeklyChallengeActionKind, WeeklyChallengeAttemptWire, WeeklyChallengeEvent, WeeklyChallengePracticeRun } from "./weekly-challenge-model";
import { getTier } from "./tier";
import { formatTier, formatTierProgress } from "./tier-view";
import { I18nManager } from "./i18n";
import { getRuntimeText } from "./runtime-text";
import { showStartupError } from "./startup-error";
import { STRATEGY_STAT_STEP } from "./strategy-deck";
import { Vector3 } from "three";
import { AdManager } from "./ad-manager";
import { getTutorialInputMode, tutorialManager } from "./tutorial";
import { createMinSizeNotice } from "./min-size-notice";
import { feedbackCopy } from "./feedback-copy";
import { finalCardValues } from "./feedback-card-preview";
import { showNextFormation } from "./stage-formation";
import { formatStageOneSurvivorsGoal, getStageOneSurvivorsBest, recordStageOneSurvivorsBest } from "./solo-survivors";
import { presentCard } from "./crazygames-progression";
import "./feedback-improvements.css";
import { shouldStartFirstTutorial } from "./lobby-recommendation";
import { PuzzlePhysicsTracker } from "./puzzle-physics";
import { applyPuzzleSpawnDefinitions } from "./puzzle-spawn";
import { PuzzleUI } from "./puzzle-ui";
import {
  PUZZLE_CATALOG, getPuzzleDefinition, getPuzzleProgress,
  loadPuzzleProgress, savePuzzleProgress, isPuzzleUnlocked,
  evaluatePuzzleAttempt, applyPuzzleEvaluation,
  type PuzzleDefinition, type PuzzleEvaluationInput,
} from "./puzzle";
import { appendPuzzlePhysicsEvidence } from "./puzzle-evidence";
import {
  createAiRuntime,
  isAiTelegraphActive,
  resetAiMatch,
} from "./ai";
import { createAimRuntime } from "./aim";
import { createAimParametersRuntime } from "./aimparams";
import { loadChessAssets } from "./assets";
import {
  applyCardPick,
  cloneRunCardState,
  computeEffectiveGeneralCardGrade,
  computePlayerLaunchSpeedMultiplier,
  computeTunedGeneralCardEffect,
  createRunCardState,
  drawUpgradeCards,
  isGiantPawnCardActive,
  isProneStartCardActive,
  resetRunCardState,
  restoreRunCardState,
  type CardId,
  type RunCardState,
  type UpgradeCard,
  UPGRADE_CARDS,
} from "./cards";
import {
  createCardEffectTuning,
  createCardTuningRuntime,
  jumpCardTuningStage,
  relayoutCurrentCardTuningBoard,
  setCardTuningGameMode,
  updateCardTuningAppliedValues,
  updateCardTuningStageNumber,
  type CardTuningAppliedValues,
} from "./card-tuning";
import {
  CARD_EFFECT_SCALE,
  GIANT_PAWN_SIZE_MULTIPLIER,
  PIECE_TYPES,
  PLAYER_MAX_SIZE_SCALE,
  STAGE_RUN_LENGTH,
} from "./config";
import {
  createGameModeRuntime,
  setStageNumber,
  switchGameMode,
  type GameMode,
  type GameModeRuntime,
} from "./game-mode";
import {
  cancelInputInteraction,
  createInputRuntime,
  handleInputPieceRemoved,
  lockInputForMatchOver,
  resetInputAfterMatch,
  setSoloRetryPowerReminder,
  selectPiece,
  switchInputMode,
  type InputMode,
} from "./input";
import {
  type PieceSide,
  PIECE_INSTANCES,
} from "./layout";
import { startGameLoop } from "./loop";
import { createTurnHud } from "./turn-hud";
import {
  createMatchRuntime,
  hideMatchResult,
  showDisconnectedMatchEnd,
  showMatchResult,
  type MatchWinner,
  showStageRunResult,
} from "./match";
import {
  createMainMenu,
  hideMainMenuAfterModeStart,
  isMenuBlocking,
  renderMainMenu,
  returnToMainMenu,
  setMainMenuReady,
  startLobbyMode,
} from "./menu";
import {
  computePermanentForceBonus,
  computePermanentWeightFraction,
  computeStageRunPayout,
  createMetaRuntime,
  getMaxClearedStage,
  loadMetaState,
  createStageRunPointState,
  discardStageRunPoints,
  recordStageRunClear,
  saveMaxClearedStage,
  saveMetaState,
  settleStageRunPoints,
  shouldOfferStageClearCards,
} from "./meta";
import {
  applyStrategyDecksToPhysics,
  createPhysicsRuntime,
  preSettlePhysics,
  promotePieceBody,
  rebuildPhysicsBoard,
  resetPhysicsPieces,
  validateSpawnOverlaps,
} from "./physics";
import {
  createSceneRuntime,
  promotePieceMesh,
  rebuildSceneBoard,
  fitCameraToBoard,
  resetScenePieces,
  synchronizePieceMeshes,
} from "./scene";
import {
  initializeSound,
  playRingOutSound,
  playStageWinSound,
  playSoundEffect,
  resetPieceHitSoundTracking,
} from "./sound";
import { openPromotionModal } from "./promotion-modal";
import {
  createTuningRuntime,
  createDefaultRuntimeTuningSettings,
  applyPuzzleTuningDefaults,
  restoreLocalTuningSettings,
  setPuzzleTuningLocked,
  reapplyTuningPhysicsSettings,
  setTuningGameMode,
  updateTuningAppliedValues,
} from "./tuning";
import type {
  ReplayDevelopmentRuntime,
  ReplayHeaderSource,
} from "./replay";
import type {
  OnlineRematchStatus,
  OnlineRuntime,
  OnlineTransport,
} from "./online";
import type { OnlineSelfTestRuntime } from "./tools/online-selftest";
import { SupabaseMatchUi } from "./supabase-match-ui";
import { SupabaseMatchmaker } from "./supabase-matchmaker";
import { isCurrentRankedMember } from "./online-member";
import { SocialService } from "./social-service";
import { openChallengeReceivedModal } from "./challenge-modal";
import { getSupabaseClient } from "./supabase-client";
import { getOrCreateUserProfile, waitForAuthChange, type UserProfile } from "./supabase-auth";
import { initializeGoogleAuth } from './google-auth';
import {
  computeEnemyStageStepValues,
  computeEnemyStageSizeMultiplier,
  computeStageBuffs,
  computeStageBoardHalfExtent,
  computeStagePieceScale,
  computeUpgradeWeightFraction,
  selectStageSpawnInstances,
  usesSoloOpeningBoard,
  type StageSpawnOptions,
} from "./stage";
import {
  canSelectTurnPiece,
  countRemainingPieces,
  createTurnRuntime,
  executeKingDefense,
  executeKingSwap,
  queueTurnLaunch,
  resetTurnRuntime,
  setMatchOverHandler,
  setPieceRemovalHandler,
  setTurnCameraMode,
  setTurnGameMode,
  wakeAllTurnPieces,
} from "./turn";
import {
  STAGE_TEMPLATE_IDS,
  backfillPuzzleMastery,
  recordMasteryDoubleOut,
  recordMasteryLaunch,
  recordMasteryPuzzle,
  recordMasteryPveVictory,
  type MasteryProgressItem,
} from "./mastery";
import { appendMasteryResult, openMasteryBook, trackedMasteryText } from "./mastery-ui";

import "./match-layout.css";

const appElement = document.querySelector<HTMLElement>("#app");

if (appElement === null) {
  throw new Error("게임 진입점 #app 요소를 찾지 못했습니다.");
}

const app: HTMLElement = appElement;

/**
 * 렌더 보드와 물리 보드의 상면이 같은 y=0 계약을 지키는지 시작 전에 확인한다.
 */
function assertBoardAgreement(
  renderTop: number,
  physicsTop: number,
  renderHalfExtent: number,
  physicsHalfExtent: number,
): void {
  const tolerance = 1e-6;
  if (
    Math.abs(renderTop) > tolerance ||
    Math.abs(physicsTop) > tolerance ||
    Math.abs(renderTop - physicsTop) > tolerance ||
    Math.abs(renderHalfExtent - physicsHalfExtent) > tolerance
  ) {
    throw new Error(
      `보드 렌더·물리 불일치: 렌더 y=${renderTop}, 물리 y=${physicsTop}, 렌더 반폭=${renderHalfExtent}, 물리 반폭=${physicsHalfExtent}`,
    );
  }
}

/**
 * 최종 에셋을 읽고 씬과 물리를 구성한 뒤 고정 스텝 루프를 시작한다.
 */
async function bootstrap(): Promise<void> {
  installUiNavigation();
  const playtest = new URLSearchParams(location.search).get("playtest") === "1" ? createStagePlaytest() : null;
  const hadPlayerProfileBeforeBoot = localStorage.getItem("ca_logged_in_user") === "true";
  const localBalancePreview = import.meta.env.DEV &&
    ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) &&
    new URLSearchParams(window.location.search).get("balance") === "local";
  const inlineLoadingPanel =
    document.querySelector<HTMLElement>("#boot-loading");
  const loadingPanel =
    inlineLoadingPanel ?? document.createElement("section");
  loadingPanel.className = "loading-panel";
  loadingPanel.setAttribute("role", "status");
  loadingPanel.setAttribute("aria-live", "polite");
  let loadingPhase =
    loadingPanel.querySelector<HTMLParagraphElement>(
      "#boot-loading-phase",
    );
  if (loadingPhase === null) {
    loadingPhase = document.createElement("p");
    loadingPhase.id = "boot-loading-phase";
    loadingPanel.replaceChildren(loadingPhase);
  }
  loadingPhase.textContent =
    getRuntimeText("startup.loading_assets");
  // app을 비울 때 인라인 부트 노드를 함께 넘겨 같은 요소를 유지한다.
  app.replaceChildren(loadingPanel);
  initializeSound();
  let portalVerifiedProfile: UserProfile | null = null;
  let isPortalGuest = () => false;
  const pendingCrazyGamesQuickMatchKey = "ca_crazygames_pending_quick_match";
  let signingInForMatch = false;
  let resumeQuickMatch = false;
  if (PLATFORM.id === "crazygames") {
    const { onIdentityChanged, getCachedUser, getSdk } = await import("./crazygames-sdk");
    const portalClient = getSupabaseClient();
    const pendingPlayer = sessionStorage.getItem(pendingCrazyGamesQuickMatchKey);
    sessionStorage.removeItem(pendingCrazyGamesQuickMatchKey);
    onIdentityChanged(() => {
      // A different portal account must never inherit an active ranked peer/session.
      const player = getCachedUser()?.__dangerousUserId;
      if (signingInForMatch && !portalVerifiedProfile && player) sessionStorage.setItem(pendingCrazyGamesQuickMatchKey, player);
      app.inert = true;
      portalClient?.realtime.disconnect();
      window.location.reload();
    });
    if (portalClient) {
      const { signInCrazyGames } = await import("./crazygames-auth");
      // Resolve the portal account before selecting its progress namespace.
      // A failed exchange still lets guests play solo or use invite-code matches.
      portalVerifiedProfile = await signInCrazyGames(portalClient).catch(() => null);
      resumeQuickMatch = !!pendingPlayer && !!portalVerifiedProfile && pendingPlayer === getCachedUser()?.__dangerousUserId;
    }
    if (getCachedUser() && !portalVerifiedProfile) {
      const notice = document.createElement("p");
      notice.className = "solo-account-notice";
      notice.setAttribute("role", "status");
      notice.textContent = soloCopy().accountUnavailable;
      document.body.append(notice);
    }
    isPortalGuest = () => getSdk() !== null && getCachedUser() === null;
  }
  const progressClient = (PLATFORM.features.accounts && PLATFORM.features.cloudProgress) || portalVerifiedProfile ? getSupabaseClient() : null;
  if (PLATFORM.features.accounts && PLATFORM.id !== "itch") await initializeGoogleAuth(progressClient);
  const progressSession = progressClient ? await progressClient.auth.getSession() : null;
  if (progressSession?.error) throw new Error("로그인 상태를 확인하지 못했습니다. 연결을 확인한 뒤 새로고침해 주세요.");
  const sessionUser = progressSession?.data.session?.user;
  const progressOwner = sessionUser && !sessionUser.is_anonymous ? sessionUser.id : null;
  const soloTabClaim = PLATFORM.features.solo ? await claimSoloRunTab(progressOwner) : "acquired";
  // Acquire the checkpoint before the loading panel can expose a partially built lobby.
  const webTabClaim = PLATFORM.id === "web" && !localBalancePreview ? await claimSoloRunTab(progressOwner) : null;
  const android = webTabClaim !== null && Capacitor.getPlatform() === "android";
  const webRecovery = webTabClaim === "acquired" || (android && webTabClaim === "session-only");
  let soloSessionOnly = soloTabClaim === "session-only";
  let progressReadPractice = false;
  if (soloTabClaim === "occupied") {
    const panel = document.createElement("section"); panel.className = "main-menu-overlay";
    const body = document.createElement("div"); body.className = "main-menu-panel";
    const message = document.createElement("p"); message.setAttribute("role", "status");
    message.textContent = soloRunText("tabOccupied");
    const reload = document.createElement("button"); reload.type = "button";
    reload.textContent = I18nManager.t("tier.retry"); reload.onclick = () => window.location.reload();
    body.append(message, reload); panel.append(body); app.replaceChildren(panel);
    loadingPanel.remove(); loadingFinished(); reload.focus(); return;
  }
  if (soloSessionOnly) useTemporaryPortalStorage();
  await progressStorage.activate(soloSessionOnly ? null : progressClient, soloSessionOnly ? null : progressOwner);
  if (PLATFORM.id === "crazygames" && progressOwner && !soloSessionOnly
    && !progressStorage.ready && progressStorage.saveFailed && !progressStorage.conflict && !progressStorage.unsafeData) {
    const copy = I18nManager.getLanguage() === "ko"
      ? { message: "계정 진행도를 불러오지 못했습니다. 다시 시도하거나, 계정에 저장되지 않는 임시 연습을 시작할 수 있습니다.", retry: "다시 시도", practice: "임시 연습 시작", retrying: "계정 진행도를 다시 확인하는 중..." }
      : { message: "Account progress could not be loaded. Retry, or play temporary practice that will not save to your account.", retry: "Retry account", practice: "Start temporary practice", retrying: "Checking account progress..." };
    const panel = document.createElement("section"); panel.className = "main-menu-overlay";
    const body = document.createElement("div"); body.className = "main-menu-panel";
    const message = document.createElement("p"); message.setAttribute("role", "status"); message.textContent = copy.message;
    const retry = document.createElement("button"); retry.type = "button"; retry.textContent = copy.retry;
    const practice = document.createElement("button"); practice.type = "button"; practice.textContent = copy.practice;
    body.append(message, retry, practice); panel.append(body); app.replaceChildren(panel);
    loadingFinished();
    await new Promise<void>(resolve => {
      retry.onclick = async () => {
        retry.disabled = true; practice.disabled = true; message.textContent = copy.retrying;
        await progressStorage.retry();
        if (progressStorage.ready) { resolve(); return; }
        message.textContent = copy.message; retry.disabled = false; practice.disabled = false;
      };
      practice.onclick = () => {
        progressReadPractice = true;
        soloSessionOnly = true;
        portalVerifiedProfile = null;
        resumeQuickMatch = false;
        useTemporaryPortalStorage();
        resolve();
      };
    });
    panel.remove();
    if (progressReadPractice) await progressStorage.activate(null, null);
  }
  if (!soloSessionOnly) {
    const challengeClient = PLATFORM.id === "crazygames" ? null : progressClient;
    await questStorage.activate(challengeClient, progressOwner);
    await weeklyChallengeStorage.activate(challengeClient, progressOwner);
  }
  if (!soloSessionOnly && progressOwner && progressClient) {
    localStorage.setItem("ca_logged_in_user", "true");
    localStorage.setItem("ca_guest_user_uuid", progressOwner);
    await getOrCreateUserProfile(progressClient);
  }
  let changingAccount = false;
  progressClient?.auth.onAuthStateChange((_event, session) => {
    const nextOwner = session?.user && !session.user.is_anonymous ? session.user.id : null;
    if (changingAccount || nextOwner === (soloSessionOnly ? progressOwner : progressStorage.owner)) return;
    changingAccount = true;
    progressStorage.suspend();
    questStorage.suspend();
    weeklyChallengeStorage.suspend();
    app.inert = true;
    if (!nextOwner) localStorage.removeItem("ca_logged_in_user");
    // Recreate the board and all in-memory progress on identity changes.
    // Do not make awaited Supabase calls inside its auth callback.
    window.setTimeout(() => { void waitForAuthChange().then(() => window.location.reload()); }, 0);
  });
  window.addEventListener("online", () => { if (!soloSessionOnly) { void progressStorage.retry(); void questStorage.retry(); void weeklyChallengeStorage.refresh(); } });
  document.addEventListener("visibilitychange", () => {
    if (soloSessionOnly) return;
    if (document.hidden) { void progressStorage.flush(); void questStorage.flush(); }
    else { void questStorage.retry(); void weeklyChallengeStorage.refresh(); }
  });
  const metaRuntime = createMetaRuntime();
  if (PLATFORM.id === "itch" && progressStorage.getItem("chessAlkkagi.meta.points") === null
    && progressStorage.getItem("chessAlkkagi.meta.upgrades") === null) saveMetaState(metaRuntime);
  // Capture before portal menus create their local guest profile.
  const firstTutorialCandidate = shouldStartFirstTutorial({
    tutorialHistory: PLATFORM.features.solo && progressStorage.getItem("has_completed_tutorial") === "started"
      ? null : progressStorage.getItem("has_completed_tutorial"),
    maxClearedStage: getMaxClearedStage(metaRuntime.storage),
    hasPlayerProfile: PLATFORM.features.solo ? false : hadPlayerProfileBeforeBoot,
    hasLaunchInvite: false,
  });
  const shouldOpenFirstFlick = !PLATFORM.features.solo || readSoloState(progressStorage.owner).intro === null;
  let launchQuickIntro = false;
  if (PLATFORM.features.solo) {
    const showStorageNotice = (): void => {
      if (progressReadPractice || (!soloSessionOnly && portalStoragePersistent) || document.querySelector("[data-portal-storage-notice]")) return;
      const notice = document.createElement("p");
      notice.className = "solo-storage-notice";
      notice.dataset.portalStorageNotice = "";
      notice.setAttribute("role", "status");
      notice.textContent = soloSessionOnly ? soloRunText("sessionFallback") : soloCopy().noSave;
      document.body.append(notice);
    };
    window.addEventListener("portal-storage-unavailable", showStorageNotice);
    window.addEventListener("portal-storage-available", () => { if (!soloSessionOnly) document.querySelector("[data-portal-storage-notice]")?.remove(); });
    showStorageNotice();
  }
  if (progressReadPractice) {
    const notice = document.createElement("p");
    notice.className = "solo-account-notice";
    notice.setAttribute("role", "status");
    notice.append(document.createTextNode(I18nManager.getLanguage() === "ko"
      ? "임시 연습 중입니다. 계정 진행도와 랭킹에는 반영되지 않습니다. "
      : "Temporary practice: progress and ranking will not be saved to your account. "));
    const retry = document.createElement("button"); retry.type = "button";
    retry.textContent = I18nManager.getLanguage() === "ko" ? "계정 다시 시도" : "Retry account";
    retry.onclick = () => window.location.reload();
    notice.append(retry); document.body.append(notice);
  }
  let tutorialInputModeBeforeStart: InputMode | null = null;
  let launchPowerPractice = false;
  let showOpeningPair = false;
  const clearStageTip = () => {
    showOpeningPair = false;
    app.querySelector(".feedback-stage-tip")?.remove();
  };
  const seenCues = new Set<string>();
  const firstCue = (name: string) => {
    const platform = PLATFORM.id === "crazygames" ? "cg" : PLATFORM.id;
    const owner = progressStorage.owner === null ? "guest" : `account:${encodeURIComponent(progressStorage.owner)}`;
    const key = `ca_${platform}_${name}_v1:${owner}`;
    if (seenCues.has(key)) return false;
    seenCues.add(key);
    try {
      if (localStorage.getItem(key) === "seen") return false;
      localStorage.setItem(key, "seen");
    } catch { /* Storage unavailable: show once per session. */ }
    return true;
  };
  let activeOnlineMatchMode: "classic" | "strategy" = "classic";
  let selectedHotseatMapId = DEFAULT_HOTSEAT_MAP_ID;
  let startModeAction:
    | ((mode: GameMode, selectedStage?: number, tutorialType?: "basic" | "advanced", mapId?: string, newSoloRun?: boolean) => Promise<void>)
    | null = null;
  let returnToMenuAction: (() => Promise<void>) | null = null;
  let confirmAbandonAction: (() => Promise<void>) | null = null;
  const menuRuntime = createMainMenu(
    app,
    metaRuntime,
    async (mode, selectedStage, tutorialType, mapId) => {
      if (!progressStorage.ready) throw new Error("계정 진행도를 먼저 불러와 주세요.");
      if (startModeAction === null) {
        throw new Error("게임 월드가 아직 준비되지 않았습니다.");
      }
      await startModeAction(mode, selectedStage, tutorialType, mapId);
    },
    async () => {
      if (returnToMenuAction === null) {
        throw new Error("메뉴 복귀 경로가 아직 준비되지 않았습니다.");
      }
      await returnToMenuAction();
    },
    async () => {
      if (confirmAbandonAction === null) {
        throw new Error("대국 포기 경로가 아직 준비되지 않았습니다.");
      }
      await confirmAbandonAction();
    },
  );
  if (progressReadPractice) {
    menuRuntime.temporaryPractice = true;
    renderMainMenu(menuRuntime);
  } else if (portalVerifiedProfile && portalVerifiedProfile.id === progressOwner) {
    menuRuntime.verifiedPortalProfile = portalVerifiedProfile;
    renderMainMenu(menuRuntime);
  }
  await installAndroidBackHandler(() => {
    if (backFromDialog(menuRuntime.overlay)) return true;
    if (menuRuntime.visible) return false;
    const puzzleLibrary = app.querySelector<HTMLButtonElement>(
      '.puzzle-ui-overlay[data-screen="playing"] button[data-action="library"]',
    );
    if (puzzleLibrary) puzzleLibrary.click();
    else if (!menuRuntime.returnButton.hidden) menuRuntime.returnButton.click();
    return true;
  });
  const weeklyNotReady = async (): Promise<void> => { throw new Error("Weekly challenge world is still loading."); };
  let weeklyUiActions: WeeklyChallengeUiActions = {
    practice: weeklyNotReady, start: weeklyNotReady, resume: weeklyNotReady,
    takeover: weeklyNotReady, terminate: weeklyNotReady, retry: weeklyNotReady,
  };
  menuRuntime.onOpenWeeklyChallenge = () => openWeeklyChallenge(weeklyChallengeStorage, weeklyUiActions);
  const assets = await loadChessAssets((event) => {
    const loadedBytes =
      Number.isFinite(event.loaded) && event.loaded > 0
        ? event.loaded
        : 0;
    if (
      event.lengthComputable &&
      Number.isFinite(event.total) &&
      event.total > 0
    ) {
      const ratio = loadedBytes / event.total;
      const percent = Number.isFinite(ratio)
        ? Math.round(Math.min(1, Math.max(0, ratio)) * 100)
        : 0;
      loadingPhase.textContent =
        getRuntimeText("startup.loading_models_percent", { percent });
      return;
    }
    const downloadedMegabytes = loadedBytes / (1024 * 1024);
    loadingPhase.textContent =
      getRuntimeText("startup.loading_models_bytes", { size: downloadedMegabytes.toFixed(1) });
  });
  if (
    PLATFORM.features.debugTools && new URLSearchParams(window.location.search).get("probe") === "1"
  ) {
    const { runDeterminismProbe } = await import(
      "./tools/determinism-probe"
    );
    window.__runDeterminismProbe = () =>
      runDeterminismProbe(assets.meta);
    console.info(
      "[결정성 프로브] window.__runDeterminismProbe() 호출 준비가 끝났습니다.",
    );
  }
  if (PIECE_INSTANCES.length !== 32) {
    throw new Error(`시작 말 개수가 32개가 아니라 ${PIECE_INSTANCES.length}개입니다.`);
  }
  const boardHalfExtent = computeStageBoardHalfExtent(
    assets.meta.cellSize,
    "hotseat",
    1,
  );
  const sceneRuntime = createSceneRuntime(
    app,
    assets,
    PIECE_INSTANCES,
    boardHalfExtent,
  );
  const pieceIdentity = createPieceIdentity(app);
  const cardHintLine = document.createElement("span");
  cardHintLine.className = "solo-picked-card";
  cardHintLine.hidden = true;
  pieceIdentity.element.querySelector("summary")!.append(cardHintLine);
  let cardHintPiece: string | null = null;

  loadingPhase.textContent = getRuntimeText("startup.preparing_physics");
  menuRuntime.piecePreviewServices = { renderer: sceneRuntime.renderer, assets };
  const physicsRuntime = await createPhysicsRuntime(
    assets.meta,
    PIECE_INSTANCES,
    boardHalfExtent,
  );
  assertBoardAgreement(
    sceneRuntime.boardTop,
    physicsRuntime.boardTop,
    sceneRuntime.boardHalfExtent,
    physicsRuntime.boardHalfExtent,
  );
  loadingPhase.textContent =
    getRuntimeText("startup.stabilizing_pieces");
  preSettlePhysics(physicsRuntime);
  resetPieceHitSoundTracking();
  synchronizePieceMeshes(sceneRuntime, physicsRuntime);
  loadingPanel.remove();
  const tuningRuntime = createTuningRuntime(app, physicsRuntime);
  const cardTuningRuntime = createCardTuningRuntime(
    app,
    GIANT_PAWN_SIZE_MULTIPLIER,
  );
  const aimRuntime = createAimRuntime(sceneRuntime);
  const aimParametersRuntime = createAimParametersRuntime(
    app,
    tuningRuntime,
    sceneRuntime,
  );
  const turnRuntime = createTurnRuntime(
    physicsRuntime,
    sceneRuntime,
    tuningRuntime.settings,
    assets.meta.cellSize,
  );
  const runCardState = createRunCardState();
  const weeklyTuningSettings = createDefaultRuntimeTuningSettings();
  let weeklyRun: WeeklyChallengePracticeRun | null = null;
  let weeklyAccountAttempt = false;
  let weeklyActionPendingCount = 0;
  let weeklyResidentRuntime = false;
  let weeklyPendingAction: { actionId: string; kind: WeeklyChallengeActionKind; playerTurn: number | null; forced: boolean } | null = null;
  let weeklyPendingAckEvent: WeeklyChallengeEvent | null = null;
  let weeklyPendingResult: PendingWeeklyResult | null = null;
  let weeklySettlementAck: Promise<boolean> | null = null;
  let weeklyRunGeneration = 0;
  let weeklyRecoveryVisible = false;
  let weeklyRunOwner: string | null = null;
  let weeklySavePending = false, weeklySaveError = false;
  const stageRunPoints = createStageRunPointState();
  const deviceRun = android && webRecovery ? androidRunStore(progressStorage.owner) : null;
  const soloLoaded = deviceRun ? await deviceRun.read().catch(() => ({ run: null, issue: "storage" as const, migrated: false }))
    : PLATFORM.features.solo || webRecovery ? readSoloRun(progressStorage.owner) : null;
  let soloRun: SoloRun | null = soloLoaded?.run ?? null;
  // Guest unlocks may lag the committed run when WebView exits abruptly.
  if (deviceRun && soloRun?.owner === null) saveMaxClearedStage(metaRuntime.storage, soloRun.points.lastClearedStage);
  let recap = readRecap(soloRun?.runId ?? "", progressStorage.owner);
  let soloSaved = soloLoaded?.issue !== "storage";
  let webCheckpointStored = webRecovery && !!soloRun;
  let soloLookupPending = false;
  let soloLastShot: { ownOut: number; enemyOut: number; forced: boolean; byAI: boolean } | undefined;
  let soloPendingHumanShot: { id: string; piece: PieceType; power: number } | undefined;
  let soloLastHumanShot: SoloHumanShot | undefined;
  let soloActionPending = false;
  let soloReadNotice: HTMLElement | null = null;
  if (soloLoaded?.issue === "invalid" || soloLoaded?.migrated && soloLoaded.issue !== "storage") {
    soloReadNotice = document.createElement("p");
    soloReadNotice.className = "solo-storage-notice"; soloReadNotice.setAttribute("role", "status");
    soloReadNotice.textContent = soloRunText(soloLoaded.issue === "invalid" ? "invalidSave" : "migrated");
    document.body.append(soloReadNotice);
  }
  const currentSoloRun = (): SoloRun | null => soloRun;
  menuRuntime.getSoloRun = currentSoloRun;
  if (webTabClaim === "occupied") menuRuntime.stageStartIssue = "tabOccupied";
  else if (deviceRun && soloLoaded?.issue === "storage") menuRuntime.stageStartIssue = "saveFailed";
  menuRuntime.onStartNewSoloRun = stage => startModeAction!("stage", stage, "basic", undefined, true);
  const reportRunSave = (next: SoloRun, saved: boolean): void => {
    if (soloRun !== next) return;
    soloSaved = saved;
    if (soloSaved && next.revision === 0) { soloReadNotice?.remove(); soloReadNotice = null; }
    if (webRecovery) {
      webCheckpointStored ||= soloSaved;
      if (!soloSaved) {
        soloReadNotice ??= document.createElement("p");
        soloReadNotice.className = "solo-storage-notice";
        soloReadNotice.setAttribute("role", "status");
        soloReadNotice.textContent = soloRunText(deviceRun || next.phase === "preparing-stage" ? "saveFailed" : "sessionOnly");
        document.body.append(soloReadNotice);
      } else { soloReadNotice?.remove(); soloReadNotice = null; }
      return;
    }
    if (!soloSaved || soloSessionOnly) {
      if (!soloSaved) reportPortalStorageUnavailable();
      const notice = document.querySelector<HTMLElement>("[data-portal-storage-notice]");
      if (notice) notice.textContent = soloRunText(soloSessionOnly ? "sessionFallback" : "sessionOnly");
    }
  };
  const commitSoloRun = (next: SoloRun): void | Promise<void> => {
    if (next.owner !== progressStorage.owner) throw new Error(soloRunText("conflict"));
    if (recap.id !== next.runId) recap = readRecap(next.runId, next.owner);
    soloRun = next;
    const replaceInvalid = next.revision === 0 && soloLoaded?.issue === "invalid";
    if (deviceRun) return deviceRun.save(next, replaceInvalid).then(saved => reportRunSave(next, saved));
    reportRunSave(next, (saveSoloRun(next) || (replaceInvalid && replaceInvalidSoloRun(next))) && portalStoragePersistent);
  };
  const closeWebRun = async (): Promise<boolean> => {
    if (!webRecovery || !soloRun) return true;
    const run = soloRun;
    const cleared = deviceRun ? await deviceRun.clear(run) : !webCheckpointStored || clearWebCheckpoint(run);
    if (!cleared || soloRun !== run) return false;
    webCheckpointStored = false;
    soloRun = null;
    soloReadNotice?.remove();
    soloReadNotice = null;
    return true;
  };
  const restoreSoloBoundary = (): void => {
    if (!soloRun) return;
    restoreRunCardState(runCardState, soloRun.cards);
    delete stageRunPoints.startedAtStage;
    Object.assign(stageRunPoints, soloRun.points);
  };
  let replayDevelopmentRuntime: ReplayDevelopmentRuntime | null =
    null;
  let gameModeRuntime: GameModeRuntime | null = null;
  menuRuntime.isStageMatch = () => gameModeRuntime?.mode === "stage";
  menuRuntime.isLocalMatch = () => gameModeRuntime?.mode === "stage" || gameModeRuntime?.mode === "hotseat";
  menuRuntime.getLocalMatchSummary = () => {
    const counts = countRemainingPieces(turnRuntime);
    const title = gameModeRuntime?.mode === "stage"
      ? I18nManager.t("lobby.stage_label", { stage: gameModeRuntime.stageNumber })
      : I18nManager.t("lobby.mode_2p_short");
    const white = gameModeRuntime?.mode === "stage" ? uiText("seatSelf") : I18nManager.t("ingame.turn_white");
    const black = gameModeRuntime?.mode === "stage" ? uiText("seatOther") : I18nManager.t("ingame.turn_black");
    return `${title} · ${white} ${counts.white} / ${black} ${counts.black}`;
  };
  menuRuntime.getPendingStagePoints = () => PLATFORM.features.solo && soloRun && soloRun.phase !== "ended" ? soloRunPayout(soloRun) : gameModeRuntime?.mode === "stage"
    ? computeStageRunPayout(stageRunPoints.lastClearedStage) - computeStageRunPayout((stageRunPoints.startedAtStage ?? 1) - 1)
    : 0;
  let puzzleInputBlocked = false;
  let puzzleUI: PuzzleUI | null = null;
  let activePuzzle: PuzzleDefinition | null = null;
  let puzzleAttempt: PuzzleEvaluationInput | null = null;
  let puzzleQuestAttemptId: string | null = null;
  let puzzleTracker: PuzzlePhysicsTracker | null = null;
  let puzzleProgress = loadPuzzleProgress();
  backfillPuzzleMastery(progressStorage, puzzleProgress);
  let masteryRun: {
    eventId: string;
    mode: GameMode;
    stageNumber: number;
    eligible: boolean;
    enemyFalls: Set<string>;
    ownFalls: Set<string>;
    playerEnemyFalls: Set<string>;
    activePlayerLaunchId: string | null;
    automaticLaunchActive: boolean;
    banner: BannerMatch;
  } | null = null;
  let questRun: { runId: string; mode: GameMode; launchOrdinal: number; eligible: boolean } | null = null;
  let questResultBaseline: QuestResultBaseline = captureQuestResultBaseline(questStorage);
  let masteryNextBoardDebug = false;
  let recentMasteryItems: MasteryProgressItem[] = [];
  const addMasteryItems = (items: readonly MasteryProgressItem[]): void => {
    for (const item of items) {
      const prior = recentMasteryItems.find(existing => existing.medalId === item.medalId);
      if (prior) { prior.after = item.after; prior.achieved = item.achieved; }
      else recentMasteryItems.push({ ...item });
    }
  };
  const tuningIsDefault = (): boolean => {
    const defaults = createDefaultRuntimeTuningSettings();
    return Object.keys(defaults).every(key => tuningRuntime.settings[key as keyof typeof defaults] === defaults[key as keyof typeof defaults])
      && Object.keys(cardTuningRuntime.defaultSettings).every(key => cardTuningRuntime.settings[key as keyof typeof cardTuningRuntime.settings] === cardTuningRuntime.defaultSettings[key as keyof typeof cardTuningRuntime.defaultSettings]);
  };
  const forkWeeklyToPersonal = (): void => {
    if (!weeklyRun) return;
    weeklyAccountAttempt = false;
    weeklyResidentRuntime = true;
    weeklyChallengeStorage.savePractice(weeklyRun);
  };
  const restoreWeeklyBoardInput = (): void => {
    hideMatchResult(matchRuntime); weeklyRecoveryVisible = false;
    resetInputAfterMatch(inputRuntime, [...physicsRuntime.pieces.values()].filter((piece) => piece.instance.side === "white").map((piece) => piece.instance.id));
  };
  const showWeeklyRecovery = (retry: () => Promise<boolean>, continuePersonal: () => Promise<void>): void => {
    if (!weeklyRun) return;
    const definition = weeklyRun.definition;
    const identity = "weekId" in definition ? definition.weekId : definition.localPracticeId;
    const definitionHash = "definitionHash" in definition ? definition.definitionHash : definition.localDefinitionHash;
    const recoveryView = weeklyChallengeStorage.view();
    const accountPrior = [recoveryView.snapshot?.records.current, recoveryView.snapshot?.records.previous].find((record) => record?.weekId === identity && record.definitionHash === definitionHash) ?? null;
    const practicePrior = recoveryView.localRecords.find((record) => record.identity === identity && record.definitionHash === definitionHash) ?? null;
    weeklyResidentRuntime = false; weeklyRecoveryVisible = true; lockInputForMatchOver(inputRuntime);
    showMatchResult(matchRuntime, "draw", "weekly", weeklyRun.stage, async () => {}, [], null, () => returnToMainMenu(menuRuntime));
    matchRuntime.restartButton.hidden = true; matchRuntime.menuButton.hidden = true;
    appendWeeklyChallengeResult(matchRuntime.resultDetails, weeklyRun.score, weeklyAccountAttempt ? accountPrior : practicePrior, weeklyAccountAttempt ? "pending" : "practice");
    appendWeeklyRecoveryControls(matchRuntime.resultDetails,
      async () => { if (!await retry()) throw new Error("Weekly synchronization is still pending."); weeklyResidentRuntime = true; restoreWeeklyBoardInput(); },
      async () => { forkWeeklyToPersonal(); await continuePersonal(); weeklyResidentRuntime = true; restoreWeeklyBoardInput(); },
      async () => { const response = await weeklyChallengeStorage.control("terminate"); if (!response?.ok) throw new Error(response?.code ?? "Unable to terminate weekly challenge."); await returnToMainMenu(menuRuntime); });
  };
  const acknowledgeWeeklyAction = (forced: boolean | null): Promise<boolean> => {
    if (!weeklyAccountAttempt || !weeklyPendingAction) return Promise.resolve(true);
    const attempt = weeklyChallengeStorage.view().snapshot?.activeAttempt;
    if (!attempt) return Promise.resolve(false);
    const pending = weeklyPendingAction;
    const runGeneration = weeklyRunGeneration, attemptId = attempt.attemptId;
    const event: WeeklyChallengeEvent = weeklyPendingAckEvent ?? { clientEventId: crypto.randomUUID(), kind: "action-ack", actionId: pending.actionId, stage: attempt.currentStage, playerTurn: pending.playerTurn, forced };
    weeklyPendingAckEvent = event;
    weeklyActionPendingCount += 1;
    return weeklyChallengeStorage.append(attempt.attemptId, attempt.revision, [event]).then((response) => {
      if (runGeneration !== weeklyRunGeneration || weeklyChallengeStorage.view().snapshot?.activeAttempt?.attemptId !== attemptId) return false;
      if (response?.ok) { weeklyPendingAction = null; weeklyPendingAckEvent = null; return true; }
      window.setTimeout(() => { if (!weeklyRecoveryVisible && gameModeRuntime?.mode === "weekly") showWeeklyRecovery(async () => acknowledgeWeeklyAction(forced), async () => {}); }, 0);
      return false;
    }).finally(() => { if (runGeneration === weeklyRunGeneration) weeklyActionPendingCount = Math.max(0, weeklyActionPendingCount - 1); });
  };
  const gateWeeklyAction = (
    kind: WeeklyChallengeActionKind,
    playerTurn: number | null,
    execute: () => boolean,
    forced = false,
  ): boolean => {
    if (gameModeRuntime?.mode !== "weekly" || weeklyRun === null || weeklyActionPendingCount > 0) return false;
    if (!weeklyAccountAttempt) {
      const applied = execute();
      if (applied) weeklyRun.status = "playing";
      return applied;
    }
    const attempt = weeklyChallengeStorage.view().snapshot?.activeAttempt;
    if (!attempt || attempt.ownerSessionId !== weeklyChallengeStorage.clientSessionId || !weeklyResidentRuntime) return false;
    const runGeneration = weeklyRunGeneration, owner = weeklyChallengeStorage.owner, sessionId = weeklyChallengeStorage.clientSessionId;
    const attemptId = attempt.attemptId, ownerFence = attempt.ownerFence, stage = attempt.currentStage;
    const actionId = crypto.randomUUID(), event: WeeklyChallengeEvent = {
      clientEventId: crypto.randomUUID(), kind: "action-begin", actionId, actionKind: kind,
      stage: attempt.currentStage, playerTurn, commandId: crypto.randomUUID(),
    };
    weeklyActionPendingCount += 1;
    const executeAcknowledgedAction = (): boolean => {
      const current = weeklyChallengeStorage.view().snapshot?.activeAttempt;
      if (weeklyRunGeneration !== runGeneration || weeklyChallengeStorage.owner !== owner || weeklyChallengeStorage.clientSessionId !== sessionId || gameModeRuntime?.mode !== "weekly" || !weeklyRun || !current || current.attemptId !== attemptId || current.currentStage !== stage || current.ownerFence !== ownerFence || current.ownerSessionId !== sessionId) return false;
      weeklyPendingAction = { actionId, kind, playerTurn, forced };
      if (execute()) {
        weeklyRun.status = "playing";
        if (kind !== "launch") void acknowledgeWeeklyAction(null);
        return true;
      }
      return false;
    };
    const submit = async (): Promise<boolean> => {
      const response = await weeklyChallengeStorage.append(attemptId, attempt.revision, [event]);
      if (!response?.ok || !response.data.receipts.some((receipt) => receipt.clientEventId === event.clientEventId && receipt.result === "action-begun")) return false;
      return executeAcknowledgedAction();
    };
    void submit().then((applied) => {
      if (weeklyRunGeneration !== runGeneration) return;
      if (!applied) showWeeklyRecovery(submit, async () => { weeklyPendingAction = null; weeklyPendingAckEvent = null; if (!execute()) throw new Error("Weekly action is no longer valid."); if (weeklyRun) weeklyRun.status = "playing"; });
    }).finally(() => { if (weeklyRunGeneration === runGeneration) weeklyActionPendingCount = Math.max(0, weeklyActionPendingCount - 1); });
    return true;
  };
  const markMasteryDebugMutation = (): void => { if (masteryRun) masteryRun.eligible = false; if (questRun) questRun.eligible = false; };
  if (PLATFORM.features.debugTools) {
    tuningRuntime.panel.addEventListener("input", markMasteryDebugMutation);
    tuningRuntime.panel.addEventListener("click", markMasteryDebugMutation);
    cardTuningRuntime.panel.addEventListener("input", markMasteryDebugMutation);
    cardTuningRuntime.panel.addEventListener("click", markMasteryDebugMutation);
  }
  progressStorage.subscribe((reset) => {
    if (reset) {
      metaRuntime.storage = progressStorage;
      metaRuntime.state = loadMetaState(metaRuntime.storage);
      puzzleProgress = loadPuzzleProgress();
      backfillPuzzleMastery(progressStorage, puzzleProgress);
      masteryRun = null;
      recentMasteryItems = [];
    }
    if (!progressStorage.ready || (reset && menuRuntime.visible)) {
      if (!progressStorage.ready) {
        menuRuntime.visible = true;
        menuRuntime.overlay.hidden = false;
        menuRuntime.closePveLobby?.();
      }
      renderMainMenu(menuRuntime);
    } else {
      const status = menuRuntime.overlay.querySelector<HTMLElement>("[data-progress-status]");
      if (status) status.textContent = progressStorage.status;
      const controls = menuRuntime.overlay.querySelector<HTMLElement>("[data-progress-controls]");
      if (controls) controls.hidden = !progressStorage.saveFailed && !progressStorage.masteryPending && !progressStorage.bannersPending;
    }
  });
  questStorage.subscribe(() => {
    if (menuRuntime.visible) updateQuestSummaries(menuRuntime.overlay, questStorage);
  });
  weeklyChallengeStorage.subscribe(() => {
    const view = weeklyChallengeStorage.view();
    weeklySavePending = view.pending.length > 0 || view.pendingCommands.length > 0;
    weeklySaveError = ["offline", "missing-server", "error", "blocked"].includes(view.syncState);
    if (weeklyAccountAttempt && weeklyResidentRuntime) {
      const attempt = view.snapshot?.activeAttempt;
      if (view.owner === weeklyRunOwner && view.syncState === "synced" && attempt && matchesWeeklyFinish(attempt, weeklyPendingResult)) {
        weeklyResidentRuntime = false;
      } else if (view.owner !== weeklyRunOwner || !attempt || attempt.ownerSessionId !== view.sessionId) {
        weeklyRunGeneration += 1; weeklyResidentRuntime = false; lockInputForMatchOver(inputRuntime);
        showWeeklyRecovery(async () => false, async () => {});
      }
    }
    if (menuRuntime.visible) updateWeeklyChallengeSummaries(menuRuntime.overlay, weeklyChallengeStorage);
  });
  let puzzleHintLevel: 0 | 1 | 2 = 0;
  let puzzleFinished = false;
  let onPuzzleLaunch: ((request: Parameters<typeof queueTurnLaunch>[1]) => void) | null = null;
  let onlineRuntime: OnlineRuntime | null = null;
  let onlineSelfTestRuntime: OnlineSelfTestRuntime | null =
    null;
  let activeMatchOpponent: { id: string; nickname: string; mmr: number } | null =
    null;
  let activeMyProfile: UserProfile | null = null;
  menuRuntime.canForfeitRound = () =>
    gameModeRuntime?.mode === "online" && onlineRuntime?.active === true &&
    activeMyProfile === null && turnRuntime.phase !== "match-over";
  menuRuntime.onForfeitRound = async () => {
    if (!menuRuntime.canForfeitRound?.() || !onlineRuntime) return;
    onlineRuntime.resign();
  };

  const recordOnlineMatchSettlement = async (matchWinner: MatchWinner): Promise<void> => {
    if (!PLATFORM.features.online || progressReadPractice) return;
    const sb = getSupabaseClient();
    const matchId = onlineRuntime?.matchId;
    const me = activeMyProfile;
    const opponent = activeMatchOpponent;
    const mySide = onlineRuntime?.mySide;
    const mode = activeOnlineMatchMode;
    if (!sb || !matchId || !me || !opponent || !mySide) return;
    const whiteId = mySide === "white" ? me.id : opponent.id;
    const blackId = mySide === "black" ? me.id : opponent.id;
    const winnerId = matchWinner === "draw" ? null : matchWinner === "white" ? whiteId : blackId;
    const wonByCurrentUser = winnerId === me.id;
    if (wonByCurrentUser && questStorage.owner === me.id) {
      try {
        const context = questStorage.captureContext();
        if (context) questStorage.capturePendingPvp(makePvpWinEvent(matchId, context.periods, context.occurredAt));
      }
      catch (error) { console.warn("Unable to capture pending quest PVP result", error); }
    } else {
      questStorage.discardPendingPvp(matchId);
    }
    const isCurrentResult = () => onlineRuntime?.matchId === matchId &&
      turnRuntime.phase === "match-over" && menuRuntime.userProfile?.id === me.id;
    const showStatus = (message: string, retry = false): void => {
      if (!isCurrentResult()) return;
      matchRuntime.resultDetails.hidden = false;
      let status = matchRuntime.resultDetails.querySelector<HTMLElement>("[data-online-settlement-status]");
      if (!status) { status = document.createElement("div"); status.dataset.onlineSettlementStatus = ""; matchRuntime.resultDetails.prepend(status); }
      status.replaceChildren(document.createTextNode(message));
      if (retry) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = getRuntimeText("online.settle_retry_btn");
        button.onclick = () => { button.disabled = true; void recordOnlineMatchSettlement(matchWinner); };
        status.appendChild(button);
      }
    };
    showStatus(getRuntimeText("online.settle_checking_opponent"));
    try {
      const { data: currentAuth } = await sb.auth.getSession();
      if (currentAuth.session?.user.id !== me.id) return;
      const result = await SupabaseMatchmaker.recordMatchResult(sb, {
        matchId, mode, winnerId, whitePlayerId: whiteId, blackPlayerId: blackId,
      });
      if (result.status === "pending") {
        showStatus(getRuntimeText("online.settle_waiting_opponent"), true);
        return;
      }
      if (wonByCurrentUser && questStorage.owner === me.id) questStorage.confirmPendingPvp(matchId);
      // 서버가 정산한 값을 읽는다. 로컬 Elo 계산이나 프로필 전적 쓰기는 하지 않는다.
      const { data } = await sb.auth.getSession();
      if (data.session?.user.id !== me.id || menuRuntime.userProfile?.id !== me.id) return;
      const profile = await getOrCreateUserProfile(sb);
      if (profile.id !== me.id || menuRuntime.userProfile?.id !== me.id) return;
      menuRuntime.userProfile = profile;
      if (menuRuntime.verifiedPortalProfile?.id === me.id && progressStorage.owner === me.id) {
        menuRuntime.verifiedPortalProfile = profile;
      }
      if (activeMyProfile?.id === profile.id) activeMyProfile = profile;
      renderMainMenu(menuRuntime);
      const delta = mySide === "white" ? result.whiteDelta : result.blackDelta;
      const rating = mode === "strategy" ? profile.strategyMmr : profile.classicMmr;
      const previousRating = rating - delta;
      const levelChange = getTier(rating).level - getTier(previousRating).level;
      const promotion = levelChange === 0 ? "" : I18nManager.t(levelChange > 0 ? "tier.promoted" : "tier.demoted") + ": " + formatTier(previousRating) + " → ";
      showStatus(getRuntimeText("online.settle_opponent_info", {
        name: opponent.nickname,
        tier: promotion + formatTier(rating),
        delta: (delta > 0 ? "+" : "") + delta,
        progress: formatTierProgress(rating),
      }));
      if (isCurrentResult()) appendQuestResult(matchRuntime.resultDetails, questResultBaseline, questStorage, () => openQuestBook(app, questStorage));
    } catch (error) {
      console.warn("대전 정산 실패:", error);
      showStatus(getRuntimeText("online.settle_failed"), true);
    }
  };

  const handleTurnTimeout = (): void => {
    if (localBalancePreview && onlineRuntime === null) return;
    if (gameModeRuntime?.mode === "puzzle") return;
    if (turnRuntime.phase !== "ready") return;

    // 현재 턴인 진영의 살아있는 말 중 하나 찾기
    const myPieces = [...physicsRuntime.pieces.values()].filter(
      (p) => p.instance.side === turnRuntime.currentSide && !turnRuntime.pendingRemovalIds.has(p.instance.id),
    );
    if (myPieces.length === 0) return;

    const chosenPiece = myPieces[0];
    const trans = chosenPiece.body.translation();
    const forwardZ = turnRuntime.currentSide === "white" ? -1 : 1;

    const timeoutLaunchRequest = {
      pieceId: chosenPiece.instance.id,
      direction: new Vector3(0, 0, forwardZ),
      normalizedPower: 0.02,
      applicationPoint: new Vector3(trans.x, trans.y + 0.1, trans.z),
      speedMultiplier: 1,
    };

    if (masteryRun) { masteryRun.activePlayerLaunchId = null; masteryRun.automaticLaunchActive = true; masteryRun.banner.eligible = false; }
    if (gameModeRuntime?.mode === "weekly" && turnRuntime.currentSide === "white") {
      gateWeeklyAction("launch", (weeklyRun?.stageOwnTurns ?? 0) + 1,
        () => queueTurnLaunch(turnRuntime, timeoutLaunchRequest).accepted, true);
    } else if (gameModeRuntime?.mode === "online" && onlineRuntime) {
      onlineRuntime.queueLocalLaunch(timeoutLaunchRequest, "timeout");
    } else {
      const queued = queueTurnLaunch(turnRuntime, timeoutLaunchRequest);
      if (queued.accepted && gameModeRuntime?.mode === "stage" && turnRuntime.currentSide === "white") marketingRuntime.timeout();
    }
  };

  const playerBanners = createPlayerBanners(app, {
    getState: () => ({
      visible: !localBalancePreview && !isMenuBlocking(menuRuntime) && gameModeRuntime !== null && !gameModeRuntime.switching && turnRuntime.phase !== "match-over",
      settling: turnRuntime.phase === "settling",
      rotating: turnRuntime.phase === "camera-rotating",
      mode: gameModeRuntime?.mode ?? "hotseat", stage: gameModeRuntime?.stageNumber ?? 1,
      currentSide: turnRuntime.currentSide, mySide: onlineRuntime?.mySide ?? null,
      remaining: countRemainingPieces(turnRuntime),
      profile: menuRuntime.userProfile, opponent: activeMatchOpponent,
      opponentDisplayName: activeMatchOpponent ? undefined : onlineRuntime?.opponentDisplayName,
      rankedMode: activeOnlineMatchMode,
      opponentBannerTheme: onlineRuntime?.opponentBannerTheme,
      opponentCosmetics: onlineRuntime?.opponentCosmetics,
      loggedIn: progressStorage.owner !== null && progressStorage.owner === menuRuntime.userProfile?.id,
    }),
    requestFriend: async (profileId, opponent) => {
      if (!PLATFORM.features.online || progressReadPractice) return { success: false, error: "" };
      const client = getSupabaseClient();
      if (!client) return { success: false, error: "login_required" };
      const { data, error } = await client.auth.getSession();
      if (error || data.session?.user.id !== profileId || data.session.user.is_anonymous) {
        return { success: false, error: "login_required" };
      }
      return SocialService.sendFriendRequest(profileId, opponent.nickname, opponent.id);
    },
  });
  const turnHud = createTurnHud(app, turnRuntime, {
    getGameMode: () => localBalancePreview && onlineRuntime === null ? "hotseat" : gameModeRuntime?.mode ?? "hotseat",
    getMySide: () => onlineRuntime?.mySide ?? null,
    isMenuVisible: () => !menuRuntime.overlay.hidden || (gameModeRuntime?.mode !== "online" && menuRuntime.confirming),
    isOnlineReady: () => !onlineConnectionBlocked && onlineRuntime?.active === true,
    onTimeoutLaunch: handleTurnTimeout,
    isTimeoutDeferred: () => gameModeRuntime?.mode === "weekly" && (weeklyActionPendingCount > 0 || weeklyRecoveryVisible),
    hasTurnTimeLimit: () => !gameModeRuntime || !usesSoloOpeningBoard(gameModeRuntime.mode, gameModeRuntime.stageNumber),
    getTrackedObjective: () => {
      if (gameModeRuntime?.mode !== "stage") return trackedMasteryText(progressStorage);
      const tracked = PLATFORM.features.solo ? null : trackedMasteryText(progressStorage);
      return tracked ?? uiText("stageGoal");
    },
  });
  const stageProgress = document.createElement("strong");
  stageProgress.className = "match-progress";
  turnHud.element.prepend(stageProgress);
  const showStageTip = (message: string) => {
    clearStageTip();
    const tip = document.createElement("aside");
    tip.className = "feedback-stage-tip";
    tip.setAttribute("aria-label", I18nManager.t("lobby.mode_stage"));
    const close = document.createElement("button"); close.textContent = "×";
    close.setAttribute("aria-label", I18nManager.t("common.close")); close.onclick = clearStageTip;
    const text = document.createElement("span");
    text.setAttribute("role", "status");
    tip.append(close, text);
    dock.prepend(tip);
    text.textContent = message;
  };
  const weeklyHud = createWeeklyChallengeHud(app);
  const shotResult = document.createElement("span");
  shotResult.dataset.shotResult = "";
  shotResult.setAttribute("role", "status");
  turnHud.objectiveBadge.append(shotResult);
  let shotResultTimer: number | undefined;
  const clearShotResult = () => {
    window.clearTimeout(shotResultTimer);
    shotResult.textContent = "";
    shotResult.style.visibility = "";
    if (shotResult.parentElement !== turnHud.objectiveBadge) turnHud.objectiveBadge.append(shotResult);
  };
  let weeklyHudLanguage = I18nManager.getLanguage();
  let weeklyHudCopy = weeklyChallengeCopy();
  let appliedEnemyBuffStepScale =
    tuningRuntime.settings.enemyStageBuffScale;
  let appliedCardEffectScale =
    tuningRuntime.settings.cardEffectScale;
  let appliedCardTuningValues: CardTuningAppliedValues = {
    gameMode: "hotseat",
    weightGrade: 0,
    forceGrade: 0,
    sizeGrade: 0,
    boardWeightFraction: 0,
    liveForceFraction: 0,
    boardRegularSizeScale: 1,
    boardGiantPawnScale: null,
    spawnedPieceCount: physicsRuntime.pieces.size,
    proneStartActive: false,
  };
  let pendingCardTuningValues: CardTuningAppliedValues = {
    ...appliedCardTuningValues,
  };
  if (PLATFORM.features.debugTools) updateCardTuningAppliedValues(
    cardTuningRuntime,
    appliedCardTuningValues,
    pendingCardTuningValues,
  );
  const playerReadoutInstances = PIECE_TYPES.map((type) => {
    const instance = PIECE_INSTANCES.find(
      (candidate) =>
        candidate.side === "white" &&
        candidate.type === type,
    );
    if (instance === undefined) {
      throw new Error(`백 ${type} 적용값 기준 말을 찾지 못했습니다.`);
    }
    return instance;
  });
  const regularCardReadoutInstance =
    playerReadoutInstances.find(
      (instance) => instance.type !== "Pawn",
    );
  const pawnCardReadoutInstance =
    playerReadoutInstances.find(
      (instance) => instance.type === "Pawn",
    );
  if (
    regularCardReadoutInstance === undefined ||
    pawnCardReadoutInstance === undefined
  ) {
    throw new Error("카드 적용값 기준 백 일반 말과 폰을 찾지 못했습니다.");
  }
  let onlineConnectionBlocked = false;
  let reconnectLobby: AbortController | null = null;
  const disconnectOverlay = document.createElement("section");
  disconnectOverlay.className = "match-result-overlay";
  disconnectOverlay.hidden = true;
  disconnectOverlay.setAttribute("role", "dialog");
  disconnectOverlay.setAttribute("aria-modal", "true");
  disconnectOverlay.innerHTML = `
    <div class="match-result-panel">
      <p>${getRuntimeText("online.reconnect_overlay_title")}</p>
      <h1>${getRuntimeText("online.reconnect_overlay_disconnected")}</h1>
      <p data-online-reconnect-status>${getRuntimeText("online.reconnect_overlay_prompt")}</p>
      <div class="match-result-actions">
        <button type="button" data-online-reconnect>${getRuntimeText("online.reconnect_overlay_create_code")}</button>
        <button type="button" data-online-abandon>${getRuntimeText("online.reconnect_overlay_abandon")}</button>
      </div>
    </div>
  `;
  app.append(disconnectOverlay);
  const reconnectStatus =
    disconnectOverlay.querySelector<HTMLElement>(
      "[data-online-reconnect-status]",
    );
  const reconnectButton =
    disconnectOverlay.querySelector<HTMLButtonElement>(
      "[data-online-reconnect]",
    );
  const abandonButton =
    disconnectOverlay.querySelector<HTMLButtonElement>(
      "[data-online-abandon]",
    );
  if (
    reconnectStatus === null ||
    reconnectButton === null ||
    abandonButton === null
  ) {
    throw new Error("온라인 재연결 화면 요소를 만들지 못했습니다.");
  }
  const showOnlineRecoveryOverlay = (protocolFailure = false): void => {
    if (!protocolFailure && turnRuntime.phase === "match-over" && !matchRuntime.overlay.hidden) return;
    marketingRuntime.connection(protocolFailure ? "protocol_error" : "lost");
    if (protocolFailure) hideMatchResult(matchRuntime);
    disconnectOverlay.querySelector(".match-result-panel > p")!.textContent = getRuntimeText("online.reconnect_overlay_title");
    disconnectOverlay.querySelector("h1")!.textContent = protocolFailure
      ? uiText("syncFailed")
      : getRuntimeText("online.reconnect_overlay_disconnected");
    reconnectStatus.textContent = protocolFailure
      ? uiText("syncRecoveryHint")
      : getRuntimeText("online.reconnect_overlay_prompt");
    reconnectButton.textContent = getRuntimeText("online.reconnect_overlay_create_code");
    reconnectButton.hidden = protocolFailure;
    abandonButton.textContent = getRuntimeText("online.reconnect_overlay_abandon");
    onlineConnectionBlocked = true;
    // 대전 준비 중 버전이 맞지 않으면 아직 열린 메뉴(30) 위에 오류를 표시한다.
    disconnectOverlay.style.zIndex = protocolFailure ? "31" : "";
    disconnectOverlay.hidden = false;
    (protocolFailure ? abandonButton : reconnectButton).focus();
  };
  const showDisconnectOverlay = (): void => showOnlineRecoveryOverlay();
  const showProtocolErrorOverlay = (error: Error): void => {
    lockInputForMatchOver(inputRuntime);
    showOnlineRecoveryOverlay(true);
    if (error.message === getRuntimeText("online.physics_version_mismatch")) {
      disconnectOverlay.querySelector("h1")!.textContent = I18nManager.t("lobby.match_start_failed");
      reconnectStatus.textContent = error.message;
      abandonButton.textContent = I18nManager.t("ingame.menu_btn");
    }
  };
  const hideDisconnectOverlay = (): void => {
    reconnectLobby?.abort();
    onlineConnectionBlocked = false;
    disconnectOverlay.hidden = true;
  };
  const onOnlineRestored = (): void => {
    marketingRuntime.connection("restored");
    hideDisconnectOverlay();
  };
  const onlineResignButton = { hidden: true };
  let readsAiTelegraphActive = (): boolean => false;
  let minSizeResumeVersion: number | null = null;
  const minSizeNotice = createMinSizeNotice(app, () => {
    const mode = gameModeRuntime?.mode;
    if (!mode || gameModeRuntime!.switching || localBalancePreview || isMenuBlocking(menuRuntime) ||
      turnRuntime.phase === "match-over") return null;
    return mode === "tutorial" ? `tutorial-${tutorialManager.tutorialType}` : mode;
  }, () => {
    // Keyups land on the notice, so keys and pointers held now would never be released.
    cancelInputInteraction(inputRuntime, false);
    // Same condition as the loop suspension below: online play keeps running and reports no stop.
    minSizeResumeVersion = gameModeRuntime?.mode !== "online" && onlineRuntime === null && onlineSelfTestRuntime === null
      ? gameplay.leave("min-size-open") : null;
  }, (coveredMilliseconds, resumed) => {
    menuRuntime.onResumeSoloConfirm?.(coveredMilliseconds);
    if (resumed && minSizeResumeVersion !== null) gameplay.enter("min-size-resume", minSizeResumeVersion);
    minSizeResumeVersion = null;
  });
  const launchSpeedMultiplier = (pieceId: string): number => {
    const piece = physicsRuntime.pieces.get(pieceId)?.instance;
    const mode = gameModeRuntime?.mode;
    if (!piece) return 1;
    if (mode === "online" && onlineRuntime) {
      const deck = piece.side === "white" ? onlineRuntime.whiteStrategyDeck : onlineRuntime.blackStrategyDeck;
      return 1 + (deck?.[piece.type]?.force ?? 0) * STRATEGY_STAT_STEP;
    }
    if (piece.side !== "white" || (mode !== "stage" && mode !== "weekly")) return 1;
    return computePlayerLaunchSpeedMultiplier(
      "stage", runCardState,
      mode === "stage" ? computePermanentForceBonus(metaRuntime.state.upgrades, piece.type) : 0,
      appliedCardEffectScale,
      createCardEffectTuning(mode === "weekly" ? cardTuningRuntime.defaultSettings : cardTuningRuntime.settings),
    );
  };
  const inputRuntime = createInputRuntime(
    sceneRuntime,
    physicsRuntime,
    aimRuntime,
    aimParametersRuntime,
    {
      isInputBlocked: () =>
        isAdActive() ||
        turnRuntime.phase === "match-over" ||
        (gameModeRuntime?.mode === "tutorial" && tutorialManager.isTransitioning) ||
        puzzleInputBlocked ||
        puzzleUI?.blocking === true ||
        weeklyActionPendingCount > 0 ||
        (gameModeRuntime?.mode === "weekly" && turnHud.remainingSeconds === 0) ||
        onlineConnectionBlocked ||
        gameModeRuntime?.switching === true ||
        isMenuBlocking(menuRuntime) ||
        minSizeNotice.shown,
      isExternalAimActive: () =>
        readsAiTelegraphActive() ||
        onlineRuntime?.isRemoteTelegraphActive() === true,
      onInputIssue: (issue, control) => {
        if (gameModeRuntime && !localBalancePreview) marketingRuntime.inputIssue(gameModeRuntime.mode, issue, control);
      },
      isPieceHoverEnabled: () =>
        gameModeRuntime?.mode === "stage" &&
        turnRuntime.phase === "ready" && turnRuntime.currentSide === "white",
      canStraightenOpeningPull: (pieceId): boolean => openingGuideActive() && openingPowerFor(pieceId) > 0,
      canSelectPiece: (pieceId) =>
        gameModeRuntime?.mode === "online"
          ? localBalancePreview && onlineRuntime === null
            ? canSelectTurnPiece(turnRuntime, pieceId)
            : onlineRuntime?.canSelectLocalPiece(pieceId) === true
          : ((gameModeRuntime?.mode !== "stage" && gameModeRuntime?.mode !== "weekly" && gameModeRuntime?.mode !== "tutorial") ||
              turnRuntime.currentSide === "white") &&
            canSelectTurnPiece(turnRuntime, pieceId),
      isCameraRotating: () =>
        turnRuntime.phase === "camera-rotating",
      canKingSwap: (pieceId) => {
        if (gameModeRuntime?.mode === "puzzle") return false;
        if (turnRuntime.phase !== "ready") {
          return false;
        }
        const side = turnRuntime.currentSide;
        if (
          turnRuntime.kingSpecialUsed[side] ||
          turnRuntime.kingSwapUsed[side] ||
          turnRuntime.kingDefenseActive[side]
        ) {
          return false;
        }
        const binding = physicsRuntime.pieces.get(pieceId);
        if (binding?.instance.type !== "King" || binding.instance.side !== side) {
          return false;
        }
        if ((gameModeRuntime?.mode === "stage" || gameModeRuntime?.mode === "weekly") && side === "black") {
          return false;
        }
        if (gameModeRuntime?.mode === "online") {
          // ponytail: 온라인 특수기는 행동·복구 상태 동기화가 지원될 때 활성화한다.
          return false;
        }
        return true;
      },
      onKingSwap: (kingPieceId, targetPieceId) => {
        const apply = () => {
          const swapped = executeKingSwap(turnRuntime, kingPieceId, targetPieceId);
          if (!swapped) return false;
          tutorialManager.showKingSwapFollowup();
          playSoundEffect("power90");
          cancelInputInteraction(inputRuntime, true);
          selectPiece(inputRuntime, kingPieceId);
          return true;
        };
        if (gameModeRuntime?.mode === "weekly") gateWeeklyAction("king-swap", null, apply);
        else apply();
      },
      onKingDefense: (kingPieceId) => {
        const apply = () => {
          const defended = executeKingDefense(turnRuntime, kingPieceId);
          if (!defended) return false;
          playSoundEffect("button");
          cancelInputInteraction(inputRuntime, true);
          selectPiece(inputRuntime, kingPieceId);
          return true;
        };
        if (gameModeRuntime?.mode === "weekly") gateWeeklyAction("king-defense", null, apply);
        else apply();
      },
      launchSpeedMultiplier,
      queueLaunch: (request) => {
        const binding = physicsRuntime.pieces.get(request.pieceId);
        const gameMode = gameModeRuntime?.mode ?? "hotseat";
        const launchRequest = { ...request, speedMultiplier: launchSpeedMultiplier(request.pieceId) };
        const accepted = gameMode === "weekly"
          ? { accepted: gateWeeklyAction("launch", (weeklyRun?.stageOwnTurns ?? 0) + 1, () => queueTurnLaunch(turnRuntime, launchRequest).accepted), reason: null }
          : gameMode === "online" &&
          onlineRuntime !== null
          ? onlineRuntime.queueLocalLaunch(launchRequest)
          : queueTurnLaunch(turnRuntime, launchRequest);
        if (accepted.accepted) {
          clearStageTip();
          if (gameMode === "tutorial") tutorialManager.recordPracticeShot(request.normalizedPower, binding?.instance.type);
          if (gameMode === "stage") prompt.hidden = true;
          if (gameMode === "stage" && binding?.instance.side === "white") {
            if (shotResult.textContent) clearShotResult();
            soloPendingHumanShot = { id: binding.instance.id, piece: binding.instance.type, power: request.normalizedPower };
            if (soloRun?.phase === "stage-ready" && soloRun.pendingRetryShot?.piece === binding.instance.type) {
              commitSoloRun(acknowledgeSoloRetryPowerReminder(soloRun));
              setSoloRetryPowerReminder(inputRuntime, null);
            }
          }
        }
        if (accepted.accepted && binding?.instance.side === "white" && questRun &&
          ["stage", "tutorial", "puzzle"].includes(gameMode) && questRun.mode === gameMode) {
          if (!tuningIsDefault()) questRun.eligible = false;
          if (questRun.eligible && isQuestPieceType(binding.instance.type)) {
            questRun.launchOrdinal += 1;
            const context = questStorage.captureContext();
            if (context) questStorage.enqueue(makePieceLaunchEvent({ source: gameMode as "stage" | "tutorial" | "puzzle", runId: questRun.runId, launchOrdinal: questRun.launchOrdinal, pieceType: binding.instance.type }, context.periods, context.occurredAt));
          }
        }
        if (accepted.accepted && binding?.instance.side === "white" && masteryRun &&
          ["stage", "tutorial", "puzzle"].includes(gameMode) && masteryRun.mode === gameMode) {
          if (!tuningIsDefault()) masteryRun.eligible = false;
          masteryRun.automaticLaunchActive = false;
          if (gameMode === "stage" && masteryRun.eligible) playtest?.shot();
          const launchEventId = `${masteryRun.eventId}:L${turnRuntime.turnNumber}:${request.pieceId}`.slice(0, 96);
          masteryRun.activePlayerLaunchId = launchEventId;
          masteryRun.banner.launchType = binding.instance.type;
          if (masteryRun.eligible) addMasteryItems(recordMasteryLaunch(progressStorage, {
            eventId: launchEventId, pieceType: binding.instance.type,
          }).items);
        }
        // Online launch acceptance is confirmed by the synchronized runtime callback below.
        if (accepted.accepted && gameMode !== "online") marketingRuntime.firstShot(gameMode);
        if (accepted.accepted && gameMode === "puzzle") onPuzzleLaunch?.(launchRequest);
        return accepted;
      },
      onModeChanged: (mode) =>
        setTurnCameraMode(turnRuntime, mode),
    },
  );
  // Keep the original pointer handlers and aim preview. The meter itself has no input events.
  const dock = document.createElement("div");
  dock.className = "match-dock";
  const readout = document.createElement("div");
  readout.className = "match-strength";
  const label = document.createElement("span");
  label.className = "match-strength-label";
  const prompt = document.createElement("span");
  prompt.className = "match-gesture";
  const guide = document.createElement("span");
  guide.className = "opening-strength";
  let firstPull = false;
  const openingPowerFor = (id: string) => id === "white-pawn-c2" ? 22 : id === "white-pawn-d2" ? 38 : 0;
  const openingGuideActive = (): boolean =>
    firstPull && !prompt.hidden && turnRuntime.turnNumber === 0 && gameModeRuntime?.mode === "stage" &&
    inputRuntime.mode === "classic" && !inputRuntime.soloRetryPowerReminder &&
    !inputRuntime.isPointerOverCancel && Math.cos(sceneRuntime.controls.getAzimuthalAngle()) < -.9998;
  let guideValue = "";
  const showFirstPull = (value: string, arrow = "") => {
    if (guideValue === value + arrow) return;
    guideValue = value + arrow;
    guide.textContent = arrow ? uiText("openingDrag", { arrow }) :
      !value ? "" : value === "angle" ? uiText("openingAngle") : uiText("openingPower", { power: value });
    guide.style.setProperty("--opening-mark", value && value !== "angle" ? value + "%" : "0%");
    guide.classList.toggle("with-mark", !!value && value !== "angle");
  };
  let selectedKnight: string | undefined;
  let jumpCue = false;
  const refreshDockCopy = () => {
    label.textContent = uiText(jumpCue ? "jumpShot" : "power");
    prompt.textContent = uiText("stagePull");
    if (stageProgress.dataset.stage) stageProgress.textContent = I18nManager.t("lobby.stage_label", { stage: stageProgress.dataset.stage });
    if (menuRuntime.returnButton.classList.contains("match-pause")) menuRuntime.returnButton.setAttribute("aria-label", uiText("pauseGame"));
  };
  refreshDockCopy();
  I18nManager.subscribe(refreshDockCopy);
  readout.append(label, guide, aimRuntime.powerReadout);
  dock.append(prompt, inputRuntime.modeToggle, readout, inputRuntime.actionBar);
  if (inputRuntime.cancelControl) dock.append(inputRuntime.cancelControl);
  app.append(dock);
  const clearFinishedMatchWork = (): void => {
    // Only discarded matches reach an ad boundary; do not freeze or shift the game clock.
    cancelInputInteraction(inputRuntime, true);
    resetAiMatch(aiRuntime);
    turnRuntime.pendingLaunch = null;
    turnRuntime.cameraRotation = null;
    turnRuntime.phase = "match-over";
  };
  if (PLATFORM.id === "poki") setBeforeAd(clearFinishedMatchWork);
  if (PLATFORM.features.debugTools) tuningRuntime.wakeAllHandler = () => {
    markMasteryDebugMutation();
    cancelInputInteraction(inputRuntime, true);
    wakeAllTurnPieces(turnRuntime);
  };
  setPieceRemovalHandler(turnRuntime, (pieceId) =>
    handleInputPieceRemoved(inputRuntime, pieceId),
  );
  const synchronizeOnlineSnapshotUi = (): void => {
    cancelInputInteraction(inputRuntime, true);
    inputRuntime.selectablePieceIds = new Set(physicsRuntime.pieces.keys());
    // A local fall can show a result before the host restores the live board.
    if (turnRuntime.phase !== "match-over") hideMatchResult(matchRuntime);
  };
  turnRuntime.onPromotionReady = (pieceId, side, _choices, onSelect) => {
    playSoundEffect("power90");
    openPromotionModal(pieceId, side, onSelect, app);
  };
  turnRuntime.onPiecePromoted = (pieceId, newType) => {
    const promoted = promotePieceBody(physicsRuntime, pieceId, newType, assets.meta);
    promotePieceMesh(sceneRuntime, assets, pieceId, newType, promoted.uniformScale);
    playSoundEffect("power90");
  };
  const aiRuntime = createAiRuntime(
    physicsRuntime,
    sceneRuntime,
    turnRuntime,
    assets.meta.cellSize,
    () => gameModeRuntime?.mode === "tutorial" && tutorialManager.isMatchStep &&
      !tutorialManager.isTransitioning && !isMenuBlocking(menuRuntime) && !gameModeRuntime.switching
      ? "stage" : gameModeRuntime?.mode ?? "hotseat",
    () => gameModeRuntime?.mode === "tutorial" ? 1 : gameModeRuntime?.stageNumber ?? 1,
    aimRuntime,
    () => undefined,
    () => appliedEnemyBuffStepScale,
  );
  menuRuntime.onResumeSoloConfirm = (pausedMilliseconds) => {
    if (gameModeRuntime?.mode === "online") return;
    inputRuntime.lastUpdateTime = null;
    if (aiRuntime.scheduledAt !== null) aiRuntime.scheduledAt += pausedMilliseconds;
    if (aiRuntime.telegraph) {
      aiRuntime.telegraph.previewAt += pausedMilliseconds;
      if (aiRuntime.telegraph.chargeStartedAt !== null) aiRuntime.telegraph.chargeStartedAt += pausedMilliseconds;
    }
    if (turnRuntime.cameraRotation) turnRuntime.cameraRotation.startedAt += pausedMilliseconds;
    if (inputRuntime.cameraTransition) inputRuntime.cameraTransition.startedAt += pausedMilliseconds;
  };
  readsAiTelegraphActive = () =>
    isAiTelegraphActive(aiRuntime);
  const computePendingCardTuningValues = (
    gameMode: GameMode,
    stageNumber: number,
  ): CardTuningAppliedValues => {
    const cardTuning = createCardEffectTuning(
      gameMode === "weekly" ? cardTuningRuntime.defaultSettings : cardTuningRuntime.settings,
    );
    const cardEffectScale =
      gameMode === "stage"
        ? tuningRuntime.settings.cardEffectScale
        : gameMode === "weekly" ? 1
        : CARD_EFFECT_SCALE;
    const stageOptions: StageSpawnOptions = {
      gameMode,
      stageNumber,
      runCards:
        gameMode === "stage" || gameMode === "weekly" ? runCardState : undefined,
      permanentUpgrades:
        gameMode === "stage"
          ? metaRuntime.state.upgrades
          : undefined,
      enemyBuffStepScale:
        gameMode === "stage"
          ? tuningRuntime.settings.enemyStageBuffScale
          : gameMode === "weekly" ? 1
          : undefined,
      cardEffectScale:
        gameMode === "stage" || gameMode === "weekly" ? cardEffectScale : undefined,
      cardTuning,
    };
    const giantPawnActive = isGiantPawnCardActive(
      gameMode,
      runCardState,
      cardTuning,
    );
    return {
      gameMode,
      weightGrade: computeEffectiveGeneralCardGrade(
        gameMode,
        runCardState,
        "weight",
        cardTuning,
      ),
      forceGrade: computeEffectiveGeneralCardGrade(
        gameMode,
        runCardState,
        "force",
        cardTuning,
      ),
      sizeGrade: computeEffectiveGeneralCardGrade(
        gameMode,
        runCardState,
        "size",
        cardTuning,
      ),
      boardWeightFraction: computeTunedGeneralCardEffect(
        gameMode,
        runCardState,
        "weight",
        cardEffectScale,
        cardTuning,
      ),
      liveForceFraction: computeTunedGeneralCardEffect(
        gameMode,
        runCardState,
        "force",
        cardEffectScale,
        cardTuning,
      ),
      boardRegularSizeScale: computeStagePieceScale(
        regularCardReadoutInstance,
        assets.meta,
        stageOptions,
      ),
      boardGiantPawnScale: giantPawnActive
        ? computeStagePieceScale(
            pawnCardReadoutInstance,
            assets.meta,
            stageOptions,
          )
        : null,
      spawnedPieceCount: selectStageSpawnInstances(
        PIECE_INSTANCES,
        stageOptions,
      ).length,
      proneStartActive: isProneStartCardActive(
        gameMode,
        runCardState,
        cardTuning,
      ),
    };
  };
  const refreshCardTuningLiveValues = (): void => {
    const gameMode = appliedCardTuningValues.gameMode;
    const stageNumber =
      gameModeRuntime?.stageNumber ?? 1;
    const cardTuning = createCardEffectTuning(
      cardTuningRuntime.settings,
    );
    appliedCardTuningValues = {
      ...appliedCardTuningValues,
      gameMode,
      forceGrade: computeEffectiveGeneralCardGrade(
        gameMode,
        runCardState,
        "force",
        cardTuning,
      ),
      liveForceFraction: computeTunedGeneralCardEffect(
        gameMode,
        runCardState,
        "force",
        appliedCardEffectScale,
        cardTuning,
      ),
    };
    pendingCardTuningValues =
      computePendingCardTuningValues(gameMode, stageNumber);
    if (PLATFORM.features.debugTools) updateCardTuningAppliedValues(
      cardTuningRuntime,
      appliedCardTuningValues,
      pendingCardTuningValues,
    );
  };
  if (PLATFORM.features.debugTools) cardTuningRuntime.settingsChangedHandler =
    refreshCardTuningLiveValues;
  const resetBoard = async (
    requestedOptions?: StageSpawnOptions,
  ): Promise<void> => {
    clearShotResult();
    soloLastShot = undefined;
    soloPendingHumanShot = undefined;
    soloLastHumanShot = undefined;
    cardHintPiece = null;
    cardHintLine.hidden = true;
    clearStageTip();
    const baseOptions = requestedOptions ?? {
      gameMode: gameModeRuntime?.mode ?? "hotseat",
      stageNumber: gameModeRuntime?.stageNumber ?? 1,
    };
    document.body.dataset.soloOpening = String(usesSoloOpeningBoard(baseOptions.gameMode, baseOptions.stageNumber));
    document.body.dataset.stageHud = String(baseOptions.gameMode === "stage");
    document.body.dataset.matchLayout = String(["stage", "hotseat", "online"].includes(baseOptions.gameMode) && !localBalancePreview);
    const canPause = PLATFORM.id === "web" && ["stage", "hotseat"].includes(baseOptions.gameMode);
    menuRuntime.returnButton.classList.toggle("match-pause", canPause);
    if (canPause) menuRuntime.returnButton.setAttribute("aria-label", uiText("pauseGame"));
    else menuRuntime.returnButton.removeAttribute("aria-label");
    stageProgress.textContent = baseOptions.gameMode === "stage" ? I18nManager.t("lobby.stage_label", { stage: baseOptions.stageNumber }) : "";
    stageProgress.dataset.total = "/ " + STAGE_RUN_LENGTH;
    prompt.hidden = baseOptions.gameMode !== "stage" || baseOptions.stageNumber !== 1;
    showFirstPull("");
    const upgrades = metaRuntime.state.upgrades;
    firstPull = !prompt.hidden && getMaxClearedStage(metaRuntime.storage) === 0 &&
      !runCardState.picksSoFar && !upgrades.playerSizeLevel && !computePermanentForceBonus(upgrades, "Pawn") &&
      !computePermanentWeightFraction(upgrades, "Pawn") && tuningIsDefault();
    stageProgress.dataset.stage = baseOptions.gameMode === "stage" ? String(baseOptions.stageNumber) : "";
    if (PLATFORM.id === "crazygames") {
      document.body.dataset.cgGuestStage = String(baseOptions.gameMode === "stage" && isPortalGuest());
    }
    turnRuntime.promotionEnabled = !(PLATFORM.features.solo && baseOptions.gameMode === "stage" && baseOptions.stageNumber <= 3);
    // The selected ID survives resets; map state is rebuilt for every match.
    if (baseOptions.gameMode === "hotseat" && !getHotseatMap(selectedHotseatMapId)) {
      throw new Error(`Unknown hotseat map: ${selectedHotseatMapId}`);
    }
    const hotseatMap = baseOptions.gameMode === "hotseat" && selectedHotseatMapId !== DEFAULT_HOTSEAT_MAP_ID
      ? getHotseatMapDefinition(selectedHotseatMapId, assets.meta) : undefined;
    if (baseOptions.gameMode === "hotseat" && selectedHotseatMapId !== DEFAULT_HOTSEAT_MAP_ID && !hotseatMap) {
      throw new Error(`Missing hotseat map definition: ${selectedHotseatMapId}`);
    }
    disposeHotseatMap(physicsRuntime, sceneRuntime);
    const stageOptions: StageSpawnOptions = {
      ...baseOptions,
      runCards:
        baseOptions.gameMode === "stage" || baseOptions.gameMode === "weekly"
          ? runCardState
          : undefined,
      permanentUpgrades:
        baseOptions.gameMode === "stage"
          ? metaRuntime.state.upgrades
          : undefined,
      enemyBuffStepScale:
        baseOptions.gameMode === "stage"
          ? tuningRuntime.settings.enemyStageBuffScale
          : baseOptions.gameMode === "weekly" ? 1
          : undefined,
      cardEffectScale:
        baseOptions.gameMode === "stage"
          ? tuningRuntime.settings.cardEffectScale
          : baseOptions.gameMode === "weekly" ? 1
          : undefined,
      cardTuning: createCardEffectTuning(
        baseOptions.gameMode === "weekly" ? cardTuningRuntime.defaultSettings : cardTuningRuntime.settings,
      ),
    };
    const boardPuzzle = stageOptions.gameMode === "puzzle" ? activePuzzle : null;
    const boardOptions: StageSpawnOptions = boardPuzzle
      ? boardPuzzle.boardTemplate === "basic"
        ? { gameMode: "puzzle", stageNumber: 1 }
        : { gameMode: "stage", stageNumber: boardPuzzle.boardStage }
      : stageOptions;
    const targetInstances = boardPuzzle
      ? boardPuzzle.pieces.map((piece, index) => ({
          id: piece.id, type: piece.type, side: piece.side,
          startingSquare: {
            file: (["a", "b", "c", "d", "e", "f", "g", "h"] as const)[index],
            rank: piece.side === "white" ? 2 as const : 7 as const,
          },
        }))
      : stageOptions.gameMode === "tutorial"
      ? tutorialManager.getStepPieces(stageOptions.stageNumber)
      : hotseatMap
      ? hotseatMap.spawns.map(spawn => spawn.instance)
      : PIECE_INSTANCES;
    const spawnInstances = selectStageSpawnInstances(
      targetInstances,
      stageOptions,
    );
    const expectedPieceCount = spawnInstances.length;
    resetAiMatch(aiRuntime);
    lockInputForMatchOver(inputRuntime);
    const nextBoardHalfExtent = hotseatMap
      ? computeStageBoardHalfExtent(assets.meta.cellSize, "hotseat", 1) * hotseatMap.boardScale
      : computeStageBoardHalfExtent(
      assets.meta.cellSize,
      boardOptions.gameMode,
      boardOptions.stageNumber,
    );
    rebuildPhysicsBoard(
      physicsRuntime,
      assets.meta,
      nextBoardHalfExtent,
      boardOptions,
    );
    rebuildSceneBoard(
      sceneRuntime,
      assets,
      nextBoardHalfExtent,
      boardOptions,
    );
    assertBoardAgreement(
      sceneRuntime.boardTop,
      physicsRuntime.boardTop,
      sceneRuntime.boardHalfExtent,
      physicsRuntime.boardHalfExtent,
    );
    resetPhysicsPieces(
      physicsRuntime,
      assets.meta,
      targetInstances,
      stageOptions,
    );
    resetScenePieces(
      sceneRuntime,
      assets,
      targetInstances,
      stageOptions,
    );
    reapplyTuningPhysicsSettings(tuningRuntime);
    if (hotseatMap) {
      installHotseatMap(physicsRuntime, sceneRuntime, hotseatMap, assets.meta);
      validateSpawnOverlaps(physicsRuntime, assets.meta, false);
    }
    if (boardPuzzle) {
      applyPuzzleSpawnDefinitions(boardPuzzle.pieces.map((piece) => ({
        pieceId: piece.id,
        normalizedX: piece.position.x,
        normalizedZ: piece.position.z,
        prone: piece.pose === "prone",
      })), { physicsRuntime, pieceMeshes: sceneRuntime.pieceMeshes, boardHalfExtent: nextBoardHalfExtent });
    }
    preSettlePhysics(physicsRuntime);
    resetPieceHitSoundTracking();
    synchronizePieceMeshes(sceneRuntime, physicsRuntime);
    resetTurnRuntime(turnRuntime);
    turnRuntime.trackOpeningContact = firstPull;
    turnHud.reset();
    playerBanners.resetFeedback();
    const runId = PLATFORM.features.solo && stageOptions.gameMode === "stage" && soloRun
      ? `solo-clear:${soloRun.runId}:${stageOptions.stageNumber}` : typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `match-${crypto.randomUUID()}` : `match-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    masteryRun = {
      eventId: runId,
      mode: stageOptions.gameMode,
      stageNumber: stageOptions.stageNumber,
      eligible: !masteryNextBoardDebug && tuningIsDefault() && !tutorialManager.powerPractice,
      enemyFalls: new Set(), ownFalls: new Set(), playerEnemyFalls: new Set(),
      activePlayerLaunchId: null, automaticLaunchActive: false,
      banner: createBannerMatch(progressStorage.owner, stageOptions.stageNumber,
        stageOptions.gameMode === "stage" && !masteryNextBoardDebug && tuningIsDefault(),
        [...physicsRuntime.pieces.values()].filter(p => p.instance.side === "white").length,
        [...physicsRuntime.pieces.values()].filter(p => p.instance.side === "black").length),
    };
    questRun = { runId: createQuestId(), mode: stageOptions.gameMode, launchOrdinal: 0, eligible: !masteryNextBoardDebug && tuningIsDefault() && !tutorialManager.powerPractice };
    questResultBaseline = captureQuestResultBaseline(questStorage);
    masteryNextBoardDebug = false;
    recentMasteryItems = [];
    // The DOM just switched from the tutorial/menu. Apply its new viewport even when
    // rebuildSceneBoard reused the same geometry, before restoring the player camera.
    const boardRect = sceneRuntime.renderer.domElement.getBoundingClientRect();
    sceneRuntime.camera.aspect = boardRect.width / Math.max(boardRect.height, 1);
    fitCameraToBoard(sceneRuntime);
    resetInputAfterMatch(inputRuntime, physicsRuntime.pieces.keys());
    setSoloRetryPowerReminder(inputRuntime, stageOptions.gameMode === "stage" && soloRun?.phase === "stage-ready" &&
      soloRun.stage === stageOptions.stageNumber ? soloRun.pendingRetryShot ?? null : null);
    const replayHeaderSource: ReplayHeaderSource = {
      gameMode: stageOptions.gameMode,
      initialSide: "white",
      ...(stageOptions.gameMode === "stage"
        ? {
            stageNumber: stageOptions.stageNumber,
            runCards: runCardState,
            permanentUpgrades: metaRuntime.state.upgrades,
          }
        : {}),
    };
    replayDevelopmentRuntime?.startRecording(
      replayHeaderSource,
    );
    const sleepingCount = [...physicsRuntime.pieces.values()].filter(
      (binding) => binding.body.isSleeping(),
    ).length;
    if (
      physicsRuntime.pieces.size !== expectedPieceCount ||
      sceneRuntime.pieceMeshes.size !== expectedPieceCount ||
      sleepingCount !== expectedPieceCount
    ) {
      throw new Error(
        `재시작 보드 검증 실패: 물리 ${physicsRuntime.pieces.size}/${expectedPieceCount}, 렌더 ${sceneRuntime.pieceMeshes.size}/${expectedPieceCount}, 수면 ${sleepingCount}/${expectedPieceCount}`,
      );
    }
    appliedEnemyBuffStepScale =
      stageOptions.enemyBuffStepScale ??
      tuningRuntime.settings.enemyStageBuffScale;
    appliedCardEffectScale =
      stageOptions.gameMode === "stage" || stageOptions.gameMode === "weekly"
        ? (stageOptions.cardEffectScale ??
          tuningRuntime.settings.cardEffectScale)
        : CARD_EFFECT_SCALE;
    const appliedCardTuning = stageOptions.cardTuning;
    if (appliedCardTuning === undefined) {
      throw new Error("보드에 적용할 카드 조절값이 없습니다.");
    }
    const giantPawnActive = isGiantPawnCardActive(
      stageOptions.gameMode,
      runCardState,
      appliedCardTuning,
    );
    const giantPawnBinding = giantPawnActive
      ? [...physicsRuntime.pieces.values()].find(
          (binding) =>
            binding.instance.side === "white" &&
            binding.instance.type === "Pawn",
        )
      : undefined;
    appliedCardTuningValues = {
      gameMode: stageOptions.gameMode,
      weightGrade: computeEffectiveGeneralCardGrade(
        stageOptions.gameMode,
        runCardState,
        "weight",
        appliedCardTuning,
      ),
      forceGrade: computeEffectiveGeneralCardGrade(
        stageOptions.gameMode,
        runCardState,
        "force",
        appliedCardTuning,
      ),
      sizeGrade: computeEffectiveGeneralCardGrade(
        stageOptions.gameMode,
        runCardState,
        "size",
        appliedCardTuning,
      ),
      boardWeightFraction: computeTunedGeneralCardEffect(
        stageOptions.gameMode,
        runCardState,
        "weight",
        appliedCardEffectScale,
        appliedCardTuning,
      ),
      liveForceFraction: computeTunedGeneralCardEffect(
        stageOptions.gameMode,
        runCardState,
        "force",
        appliedCardEffectScale,
        appliedCardTuning,
      ),
      boardRegularSizeScale: computeStagePieceScale(
        regularCardReadoutInstance,
        assets.meta,
        stageOptions,
      ),
      boardGiantPawnScale:
        giantPawnBinding?.uniformScale ?? null,
      spawnedPieceCount: physicsRuntime.pieces.size,
      proneStartActive: isProneStartCardActive(
        stageOptions.gameMode,
        runCardState,
        appliedCardTuning,
      ),
    };
    pendingCardTuningValues =
      computePendingCardTuningValues(
        stageOptions.gameMode,
        stageOptions.stageNumber,
      );
    if (PLATFORM.features.debugTools) updateCardTuningAppliedValues(
      cardTuningRuntime,
      appliedCardTuningValues,
      pendingCardTuningValues,
    );
    updateCardTuningStageNumber(
      cardTuningRuntime,
      stageOptions.stageNumber,
    );
    if (stageOptions.gameMode !== "stage" && stageOptions.gameMode !== "weekly") {
      if (PLATFORM.features.debugTools) updateTuningAppliedValues(tuningRuntime, {
        gameMode: stageOptions.gameMode,
        stageNumber: stageOptions.stageNumber,
        enemyWeightFraction: 0,
        enemyWeightSteps: 0,
        enemyForceFraction: 0,
        enemyForceSteps: 0,
        enemySizeFraction: 0,
        enemySizeSteps: 0,
        enemyPawnTier: "none",
        playerWeightFractions: [],
        playerForceFractions: [],
        playerSizeFraction: 0,
        playerSizeAtCap: false,
      });
    } else {
      const stageBuffs = computeStageBuffs(
        stageOptions.stageNumber,
      );
      const enemyStepValues = computeEnemyStageStepValues(
        stageOptions.enemyBuffStepScale,
      );
      const playerSizeInstance =
        playerReadoutInstances.find(
          (instance) => instance.type !== "Pawn",
        );
      if (playerSizeInstance === undefined) {
        throw new Error("백 일반 크기 적용값 기준 말을 찾지 못했습니다.");
      }
      const playerSizeScale = computeStagePieceScale(
        playerSizeInstance,
        assets.meta,
        stageOptions,
      );
      if (PLATFORM.features.debugTools) updateTuningAppliedValues(tuningRuntime, {
        gameMode: stageOptions.gameMode,
        stageNumber: stageOptions.stageNumber,
        enemyWeightFraction:
          enemyStepValues.weightStep * stageBuffs.weightSteps,
        enemyWeightSteps: stageBuffs.weightSteps,
        enemyForceFraction:
          enemyStepValues.forceStep * stageBuffs.forceSteps,
        enemyForceSteps: stageBuffs.forceSteps,
        enemySizeFraction:
          computeEnemyStageSizeMultiplier(
            stageOptions.stageNumber,
            stageOptions.enemyBuffStepScale,
          ) - 1,
        enemySizeSteps: stageBuffs.sizeSteps,
        enemyPawnTier: stageBuffs.pawnTier,
        playerWeightFractions: playerReadoutInstances.map(
          (instance) =>
            computeUpgradeWeightFraction(
              instance,
              stageOptions,
            ),
        ),
        playerForceFractions: playerReadoutInstances.map(
          (instance) =>
            computePlayerLaunchSpeedMultiplier(
              stageOptions.gameMode,
              runCardState,
              stageOptions.gameMode === "stage" ? computePermanentForceBonus(
                metaRuntime.state.upgrades,
                instance.type,
              ) : 0,
              stageOptions.cardEffectScale,
            ) - 1,
        ),
        playerSizeFraction: playerSizeScale - 1,
        playerSizeAtCap:
          Math.abs(
            playerSizeScale - PLAYER_MAX_SIZE_SCALE,
          ) < 1e-9,
      });
    }
    if (stageOptions.gameMode === "stage" && ([1, 5].includes(stageOptions.stageNumber) ||
        ([2, 3, 7].includes(stageOptions.stageNumber) &&
          (PLATFORM.features.solo || getMaxClearedStage(metaRuntime.storage) < stageOptions.stageNumber)))) {
      const copy = feedbackCopy();
      const stageOneBest = stageOptions.stageNumber === 1 ? getStageOneSurvivorsBest(progressStorage.owner) : null;
      const showOpeningCue = firstPull && stageOneBest === null && firstCue("stage1_opening_cue");
      if (stageOptions.stageNumber !== 1 || stageOneBest !== null || showOpeningCue) {
        showStageTip(stageOptions.stageNumber === 1
          ? showOpeningCue ? copy.stageOneOpeningCue : formatStageOneSurvivorsGoal(stageOneBest) ?? copy.stageOpening
          : stageOptions.stageNumber === 2 ? copy.rookChoice
          : stageOptions.stageNumber === 3 ? copy.knightChoice
          : stageOptions.stageNumber === 5 ? copy.bishopLane : copy.pocketWall);
        if (showOpeningCue) showOpeningPair = true;
      }
    }
    if (stageOptions.gameMode === "stage" && masteryRun.eligible) playtest?.start(stageOptions.stageNumber);
    console.info(
      `[대국] 다시 시작 완료: 백 선공, 물리 ${physicsRuntime.pieces.size}/${expectedPieceCount}, 렌더 ${sceneRuntime.pieceMeshes.size}/${expectedPieceCount}, 수면 ${sleepingCount}/${expectedPieceCount}`,
    );
  };
  if (PLATFORM.features.debugTools) {
    cardTuningRuntime.relayoutHandler = async (): Promise<void> => {
      masteryNextBoardDebug = true;
      markMasteryDebugMutation();
      if (gameModeRuntime === null) {
        throw new Error("현재 대전 모드가 준비되지 않았습니다.");
      }
      if (gameModeRuntime.switching) {
        throw new Error(
          "대전 모드 전환 중에는 현재 판을 다시 깔 수 없습니다.",
        );
      }
      await relayoutCurrentCardTuningBoard(
        () => ({
          gameMode: gameModeRuntime?.mode ?? "hotseat",
          stageNumber: gameModeRuntime?.stageNumber ?? 1,
          runCardsSignature: JSON.stringify(runCardState),
          permanentUpgradesSignature: JSON.stringify(
            metaRuntime.state.upgrades,
          ),
          points: metaRuntime.state.points,
          stageRunPointsSignature: JSON.stringify(stageRunPoints),
        }),
        async (gameMode, stageNumber) => {
          await resetBoard({ gameMode, stageNumber });
        },
      );
    };
    cardTuningRuntime.stageJumpHandler = async (
      targetStageNumber: number,
    ): Promise<void> => {
      masteryNextBoardDebug = true;
      markMasteryDebugMutation();
      if (gameModeRuntime === null) {
        throw new Error("현재 대전 모드가 준비되지 않았습니다.");
      }
      if (gameModeRuntime.switching) {
        throw new Error(
          "대전 모드 전환 중에는 스테이지를 이동할 수 없습니다.",
        );
      }
      await jumpCardTuningStage(
        targetStageNumber,
        () => ({
          gameMode: gameModeRuntime?.mode ?? "hotseat",
          stageNumber: gameModeRuntime?.stageNumber ?? 1,
          runCardsSignature: JSON.stringify(runCardState),
          permanentUpgradesSignature: JSON.stringify(
            metaRuntime.state.upgrades,
          ),
          points: metaRuntime.state.points,
          stageRunPointsSignature: JSON.stringify(stageRunPoints),
        }),
        (stageNumber) => {
          if (gameModeRuntime === null) {
            throw new Error("현재 대전 모드가 준비되지 않았습니다.");
          }
          setStageNumber(gameModeRuntime, stageNumber);
        },
        (lastClearedStage, startedAtStage) => {
          // Y 패널 점프만 정상 승리 정산의 직전 단계 기준을 맞추며 일반 진행은 기존 기록 함수를 유지한다.
          stageRunPoints.lastClearedStage = lastClearedStage;
          delete stageRunPoints.startedAtStage;
          if (startedAtStage !== undefined) stageRunPoints.startedAtStage = startedAtStage;
        },
        async (gameMode, stageNumber) => {
          await resetBoard({ gameMode, stageNumber });
        },
      );
    };
  }
  gameModeRuntime = createGameModeRuntime(async (mode) => {
    const previousMode = gameModeRuntime?.mode ?? "hotseat";
    const previousCards = cloneRunCardState(runCardState);
    const previousRunPoints = { ...stageRunPoints };
    const nextRunPoints = createStageRunPointState(mode === "stage" ? gameModeRuntime?.stageNumber ?? 1 : 1);
    if (mode === "weekly" && weeklyRun) restoreRunCardState(runCardState, weeklyRun.cards);
    else resetRunCardState(runCardState);
    delete stageRunPoints.startedAtStage;
    Object.assign(stageRunPoints, nextRunPoints);
    if (mode === "stage" && soloRun && (PLATFORM.features.solo || webRecovery && soloRun.stage === gameModeRuntime?.stageNumber)) {
      restoreSoloBoundary();
    }
    setTurnGameMode(turnRuntime, mode);
    turnRuntime.tuningSettings = mode === "weekly" ? weeklyTuningSettings : tuningRuntime.settings;
    setTuningGameMode(tuningRuntime, mode);
    setCardTuningGameMode(cardTuningRuntime, mode);
    if (mode === "puzzle") {
      applyPuzzleTuningDefaults(tuningRuntime);
      setPuzzleTuningLocked(tuningRuntime, true);
    }
    try {
      const stageNumber = gameModeRuntime?.stageNumber ?? 1;
      await resetBoard({ gameMode: mode, stageNumber });
      if (mode === "stage" && !PLATFORM.features.solo) {
        if (webRecovery && (!soloRun || soloRun.stage !== stageNumber)) {
          if (!await closeWebRun()) throw new Error(soloRunText("saveFailed"));
          await commitSoloRun(createSoloRun(progressStorage.owner, stageNumber));
          if (deviceRun && !soloSaved) {
            // A retry must write a fresh checkpoint, not resume the unsaved one.
            soloRun = null;
            throw new Error(soloRunText("saveFailed"));
          }
        }
        recap = readRecap(soloRun?.runId ?? createQuestId(), progressStorage.owner);
      }
    } catch (error: unknown) {
      restoreRunCardState(runCardState, previousCards);
      delete stageRunPoints.startedAtStage;
      Object.assign(stageRunPoints, previousRunPoints);
      setTurnGameMode(turnRuntime, previousMode);
      turnRuntime.tuningSettings = previousMode === "weekly" ? weeklyTuningSettings : tuningRuntime.settings;
      setTuningGameMode(tuningRuntime, previousMode);
      setCardTuningGameMode(cardTuningRuntime, previousMode);
      throw error;
    }
  });
  const matchRuntime = createMatchRuntime(app, resetBoard);
  const matchResultPanel =
    matchRuntime.overlay.querySelector<HTMLElement>(
      ".match-result-panel",
    );
  const matchResultActions =
    matchRuntime.overlay.querySelector<HTMLElement>(
      ".match-result-actions",
    );
  if (matchResultPanel === null || matchResultActions === null) {
    throw new Error("온라인 재대결 버튼을 넣을 결과 화면이 없습니다.");
  }
  const rematchStatusText = document.createElement("p");
  rematchStatusText.hidden = true;
  rematchStatusText.setAttribute("aria-live", "polite");
  const rematchButton = document.createElement("button");
  rematchButton.type = "button";
  rematchButton.textContent = getRuntimeText("online.rematch_btn");
  rematchButton.hidden = true;
  const rematchCancelButton = document.createElement("button");
  rematchCancelButton.type = "button";
  rematchCancelButton.textContent = getRuntimeText("online.rematch_cancel_btn");
  rematchCancelButton.hidden = true;
  const rematchAcceptButton = document.createElement("button");
  rematchAcceptButton.type = "button";
  rematchAcceptButton.textContent = getRuntimeText("online.rematch_accept_btn");
  rematchAcceptButton.hidden = true;
  const rematchDeclineButton = document.createElement("button");
  rematchDeclineButton.type = "button";
  rematchDeclineButton.textContent = getRuntimeText("online.rematch_decline_btn");
  rematchDeclineButton.hidden = true;
  matchResultPanel.insertBefore(
    rematchStatusText,
    matchResultActions,
  );
  matchResultActions.prepend(
    rematchButton,
    rematchCancelButton,
    rematchAcceptButton,
    rematchDeclineButton,
  );

  // 온라인 결과와 연결 상태를 함께 보고 필요한 재대결 조작만 노출한다.
  const renderRematchControls = (
    status: OnlineRematchStatus | null,
  ): void => {
    if (gameModeRuntime?.mode === "online" && status?.connected && status.phase === "failed") {
      // Board preparation may already have cleared the previous winner and overlay.
      showDisconnectedMatchEnd(matchRuntime, () => returnToMainMenu(menuRuntime, true));
      matchRuntime.winnerHeading.textContent = getRuntimeText("online.rematch_btn");
    }
    rematchCancelButton.textContent = getRuntimeText("online.rematch_cancel_btn");
    rematchAcceptButton.textContent = getRuntimeText("online.rematch_accept_btn");
    rematchDeclineButton.textContent = getRuntimeText("online.rematch_decline_btn");
    const showsOnlineResult =
      gameModeRuntime?.mode === "online" &&
      (matchRuntime.winner !== null || !matchRuntime.overlay.hidden) &&
      status?.connected === true;
    rematchButton.hidden = true;
    rematchCancelButton.hidden = true;
    rematchAcceptButton.hidden = true;
    rematchDeclineButton.hidden = true;
    rematchButton.disabled = false;
    rematchButton.textContent = getRuntimeText("online.rematch_btn");
    rematchStatusText.hidden = true;
    rematchStatusText.textContent = "";
    if (!showsOnlineResult || status === null) {
      return;
    }
    if (status.phase === "idle") {
      rematchButton.hidden = false;
      return;
    }
    rematchStatusText.hidden = false;
    rematchStatusText.textContent = status.message;
    if (status.phase === "outgoing") {
      rematchButton.hidden = false;
      rematchButton.disabled = true;
      rematchButton.textContent = getRuntimeText("online.rematch_waiting_response");
      rematchCancelButton.hidden = false;
    } else if (status.phase === "incoming") {
      rematchAcceptButton.hidden = false;
      rematchDeclineButton.hidden = false;
    } else if (status.phase === "declined" || status.phase === "failed") {
      rematchButton.hidden = false;
    }
  };

  // 재대결 UI 오류는 전체 스택을 남기고 결과 화면에서 이유를 바로 보여 준다.
  const showRematchActionError = (error: unknown): void => {
    const fullError =
      error instanceof Error
        ? (error.stack ?? error.message)
        : String(error);
    console.error(fullError);
    rematchStatusText.hidden = false;
    rematchStatusText.textContent = uiText("connectionHelp");
  };
  rematchButton.addEventListener("click", () => {
    try {
      onlineRuntime?.offerRematch();
    } catch (error: unknown) {
      showRematchActionError(error);
    }
  });
  rematchCancelButton.addEventListener("click", () => {
    try {
      onlineRuntime?.cancelRematch();
    } catch (error: unknown) {
      showRematchActionError(error);
    }
  });
  rematchAcceptButton.addEventListener("click", () => {
    try {
      onlineRuntime?.respondRematch(true);
    } catch (error: unknown) {
      showRematchActionError(error);
    }
  });
  rematchDeclineButton.addEventListener("click", () => {
    try {
      onlineRuntime?.respondRematch(false);
    } catch (error: unknown) {
      showRematchActionError(error);
    }
  });

  turnRuntime.onMasterySettlement = (evidence) => {
    if (gameModeRuntime?.mode === "stage" && turnRuntime.lastLaunchInitialSpeed > 0) {
      if (evidence.launchingSide === "white") {
        const shot = soloPendingHumanShot;
        soloLastHumanShot = shot && { piece: shot.piece, power: shot.power,
          shooterOut: evidence.removedPieces.some(piece => piece.id === shot.id) };
      }
      soloLastShot = { ownOut: evidence.removedPieces.filter(p => p.side === "white").length,
        enemyOut: evidence.removedPieces.filter(p => p.side === "black").length, forced: evidence.forced,
        byAI: evidence.launchingSide === "black" };
      if (!soloLastShot.byAI && soloPendingHumanShot && masteryRun?.eligible && !masteryRun.automaticLaunchActive) {
        marketingRuntime.shotResult(soloPendingHumanShot.power, soloLastShot.ownOut > 0, soloLastShot.enemyOut > 0);
        if (soloLastShot.enemyOut > 0) playtest?.out();
        const stage = gameModeRuntime.stageNumber;
        recordStage(recap, progressStorage.owner, stage, { stage, piece: soloPendingHumanShot.piece,
          power: soloPendingHumanShot.power, enemyOut: soloLastShot.enemyOut, ownOut: soloLastShot.ownOut });
      }
      if (firstPull && turnRuntime.turnNumber === 0 && !soloLastShot.byAI && soloPendingHumanShot &&
          !evidence.forced && soloLastShot.ownOut && !soloLastShot.enemyOut) {
        showStageTip(uiText(turnRuntime.lastLaunchHitOpponent ? "openingHitOut" : "openingMiss"));
      }
      if (!soloLastShot.byAI && soloPendingHumanShot && soloLastShot.enemyOut >= 2) {
        clearShotResult();
        const { enemyOut, ownOut } = soloLastShot;
        const copy = feedbackCopy();
        shotResult.dataset.shotResult = ownOut ? "trade" : "clean";
        shotResult.textContent = ownOut ? copy.multiOutTrade(enemyOut, ownOut) : copy.multiOutClean(enemyOut);
        shotResultTimer = window.setTimeout(() => {
          // Keep the result buttons in place if the winning shot ended the match.
          if (shotResult.parentElement === turnHud.objectiveBadge) shotResult.textContent = "";
          else shotResult.style.visibility = "hidden";
        }, 2400);
      }
      soloPendingHumanShot = undefined;
    }
    const run = masteryRun;
    if (!run || run.mode !== (gameModeRuntime?.mode ?? "hotseat")) return;
    if (!tuningIsDefault()) run.eligible = false;
    for (const piece of evidence.removedPieces) {
      if (piece.side === "white") run.ownFalls.add(piece.id);
      else if (!run.automaticLaunchActive) {
        run.enemyFalls.add(piece.id);
        if (evidence.launchingSide === "white") run.playerEnemyFalls.add(piece.id);
      }
    }
    if (run.eligible && !run.automaticLaunchActive && evidence.launchingSide === "white" &&
      run.activePlayerLaunchId && (run.mode === "stage" || run.mode === "puzzle")) {
      const fallenEnemies = evidence.removedPieces.filter(piece => piece.side === "black").map(piece => piece.id);
      if (fallenEnemies.length >= 2) addMasteryItems(recordMasteryDoubleOut(progressStorage, {
        eventId: run.activePlayerLaunchId, enemyPieceIds: fallenEnemies, fallCount: fallenEnemies.length,
      }).items);
    }
    settleBannerMatch(progressStorage, run.banner, {
      eventId: run.activePlayerLaunchId,
      enemyPieceIds: evidence.removedPieces.filter(piece => piece.side === "black").map(piece => `${run.eventId}:${piece.id}`),
      ownRemaining: [...physicsRuntime.pieces.values()].filter(p => p.instance.side === "white").length,
      enemyRemaining: [...physicsRuntime.pieces.values()].filter(p => p.instance.side === "black").length,
      playerLaunch: evidence.launchingSide === "white",
      eligible: run.eligible && run.mode === "stage" && !run.automaticLaunchActive,
    });
    run.activePlayerLaunchId = null;
    run.automaticLaunchActive = false;
  };

  turnRuntime.onTurnSettled = (settled) => {
    if (settled) marketingRuntime.activity();
    if (settled && gameModeRuntime?.mode === "weekly" && weeklyRun) {
      countWeeklySettledTurn(weeklyRun, settled.finishedSide);
      if (settled.finishedSide === "white" && weeklyPendingAction?.kind === "launch") {
        weeklySettlementAck = acknowledgeWeeklyAction(settled.forced || weeklyPendingAction.forced);
      }
    }
    if (gameModeRuntime?.mode === "tutorial") {
      if (!tutorialManager.isActive || tutorialManager.isTransitioning) return;
      const remainingPieces = [...physicsRuntime.pieces.values()];
      const remainingBlack = remainingPieces.filter(
        (p) => p.instance.side === "black",
      );
      const hasCustomStrikePoint =
        turnRuntime.lastLaunchHasCustomStrike ||
        inputRuntime.aimParametersRuntime.strikePointOverride !== null;
      const checkResult = tutorialManager.checkStepClear(
        remainingBlack.length,
        remainingBlack.map((p) => ({ type: p.instance.type })),
        turnRuntime.lastLaunchHitOpponent,
        hasCustomStrikePoint,
      );

      const ownKingLost = tutorialManager.isMatchStep && !remainingPieces.some(p =>
        p.instance.side === "white" && (PLATFORM.features.solo && tutorialManager.tutorialType === "basic" || p.instance.type === "King"));
      if (checkResult.cleared && !ownKingLost) {
        void tutorialManager.handleStepSuccess(remainingPieces.some(p => p.instance.side === "white"));
      } else if (!tutorialManager.isMatchStep || ownKingLost) {
        if (checkResult.hint) {
          tutorialManager.showFailureHint(checkResult.hint);
        }
        else tutorialManager.showFailureHint(I18nManager.t("common.retry"));
        void tutorialManager.retryStep(checkResult.hint);
      }
    }
  };

  let soloConfirmedPayout: number | undefined;
  const showStageOffer = (completed: number, current: RunCardState, cards: readonly UpgradeCard[],
    pick: (id: CardId) => Promise<void>, menu: (() => Promise<void>) | null) => {
    const settings = tuningRuntime.settings;
    const options = {
      gameMode: "stage" as const, stageNumber: completed + 1, runCards: current,
      permanentUpgrades: metaRuntime.state.upgrades, enemyBuffStepScale: settings.enemyStageBuffScale,
      cardEffectScale: settings.cardEffectScale, cardTuning: createCardEffectTuning(cardTuningRuntime.settings),
    };
    const pawnCount = (runCards: RunCardState) => selectStageSpawnInstances(PIECE_INSTANCES, { ...options, runCards })
      .filter(p => p.side === "white" && p.type === "Pawn").length;
    const previews = Object.fromEntries(cards.map(({ id }) => {
      const next = cloneRunCardState(current);
      applyCardPick(next, id, options.cardEffectScale);
      if (id === "giantPawn") return [id, { pawnsLost: pawnCount(current) - pawnCount(next) }];
      if (id === "proneStart") return [id, {}];
      const bonus = (state: RunCardState) => computeTunedGeneralCardEffect("stage", state, id, options.cardEffectScale, options.cardTuning);
      return [id, {
        before: bonus(current), after: bonus(next),
        appliedValues: finalCardValues(id, current, next, options, assets.meta,
          physicsRuntime.pieces.values(), settings.maxLaunchSpeed, I18nManager.getLanguage()),
      }];
    }));
    playtest?.offer(completed, cards.map(card => card.id));
    showMatchResult(matchRuntime, "white", "stage", completed, async () => {}, cards, async id => {
      await pick(id);
      playtest?.pick(completed, id);
    }, menu, null, previews);
    marketingRuntime.upgrade(completed, false);
    showNextFormation(matchRuntime, cards, options, assets.meta);
  };
  const advanceWithCard = async (run: SoloRun, cardId: CardId): Promise<void> => {
    if (soloRun !== run || run.phase !== "awaiting-card") return;
    const selected = chooseSoloRunCard(run, cardId, tuningRuntime.settings.cardEffectScale);
    await commitSoloRun(selected);
    if (soloRun !== selected) return;
    if (run.platform === "web" && !soloSaved) {
      soloRun = run;
      throw new Error(soloRunText("saveFailed"));
    }
    marketingRuntime.upgrade(run.stage, true);
    await prepareSoloRunBoard();
  };
  const presentSoloRun = (): void => {
    if (!soloRun) return;
    clearStageTip();
    if (menuRuntime.visible) hideMainMenuAfterModeStart(menuRuntime);
    turnRuntime.phase = "match-over";
    lockInputForMatchOver(inputRuntime);
    if (soloRun.phase === "awaiting-card") {
      const run = soloRun;
      const cards = run.offer!.choices.map(id => getSoloRunOfferCard(run, id, tuningRuntime.settings.cardEffectScale)!);
      showStageOffer(run.stage, run.cards, cards, cardId => advanceWithCard(run, cardId), () => returnToMainMenu(menuRuntime));
      matchRuntime.overlay.dataset.soloRunState = run.phase;
      matchRuntime.menuButton.hidden = false;
      matchRuntime.menuButton.textContent = soloRunText("menu");
    } else {
      showSoloRunState(matchRuntime, soloRun, async () => {
        if (soloLookupPending) await resumeSoloRun();
        else if (soloRun?.phase === "ending") await settleSoloRun();
        else await prepareSoloRunBoard();
      }, () => returnToMainMenu(menuRuntime), countRemainingPieces(turnRuntime), soloConfirmedPayout);
      if (soloRun.phase === "stage-result" || soloRun.phase === "ended") {
        appendRecap(matchRuntime.resultDetails, soloRun.stage, soloRun.cards, recap,
          soloRun.phase === "stage-result" && soloRun.result?.observed ? soloRun.result : undefined);
      }
      if (soloLookupPending) {
        matchRuntime.winnerHeading.textContent = soloRunText("settlementPending");
        matchRuntime.restartButton.textContent = soloRunText("settlementRetry");
      }
    }
    if (!soloSaved || soloSessionOnly) {
      matchRuntime.actionStatus.hidden = false;
      matchRuntime.actionStatus.textContent = soloRunText(soloSessionOnly ? "sessionFallback" : "sessionOnly");
    }
  };
  const prepareSoloRunBoard = async (): Promise<void> => {
    if (!soloRun || soloActionPending || soloRun.owner !== progressStorage.owner) return;
    soloActionPending = true;
    try {
      const retry = soloRun.phase === "stage-result";
      if (retry) commitSoloRun(retrySoloRun(soloRun));
      if (soloRun.phase !== "stage-ready" && soloRun.phase !== "preparing-stage") return;
      const run = soloRun;
      restoreSoloBoundary();
      if (gameModeRuntime!.mode !== "stage") await switchGameMode(gameModeRuntime!, "stage", true, run.stage);
      else {
        setStageNumber(gameModeRuntime!, run.stage);
        await resetBoard({ gameMode: "stage", stageNumber: run.stage });
      }
      if (soloRun.runId !== run.runId || soloRun.revision !== run.revision || run.owner !== progressStorage.owner) return;
      if (run.phase === "preparing-stage") commitSoloRun(readySoloRun(run));
      else commitSoloRun(run);
      ensureGameLoopStarted();
      hideMatchResult(matchRuntime);
      if (retry) playtest?.retry();
      gameplay.enter(run.platform === "web" && run.phase === "preparing-stage" ? "stage-card-next" : "solo-stage-retry");
      marketingRuntime.startLocalMatch("stage", run.stage);
    } catch (error) {
      presentSoloRun();
      matchRuntime.actionStatus.hidden = false;
      matchRuntime.actionStatus.textContent = soloRunText("prepareFailed");
      throw error;
    } finally { soloActionPending = false; }
  };
  const settleSoloRun = async (): Promise<void> => {
    if (!soloRun || soloActionPending || soloRun.owner !== progressStorage.owner) return;
    soloActionPending = true;
    try {
      if (!portalStoragePersistent && !soloSessionOnly) retryPortalWrites();
      const retrying = soloRun.phase === "ending";
      if (!retrying) commitSoloRun(endSoloRun(soloRun));
      const run = soloRun;
      if (soloSessionOnly) {
        commitSoloRun(finishSoloRun(run));
        soloConfirmedPayout = 0;
        presentSoloRun();
        return;
      }
      // A failed migration/end write must not create a fresh credit on each reload.
      if (retrying && !soloSaved && portalStoragePersistent) soloSaved = saveSoloRun(run);
      if (!soloSaved) { presentSoloRun(); return; }
      const result = await progressStorage.settleSoloRun({ settlementId: run.settlementId, runId: run.runId,
        rulesVersion: run.rulesVersion, startStage: run.startStage, lastClearedStage: run.points.lastClearedStage });
      if (!soloRun || soloRun.runId !== run.runId || run.owner !== progressStorage.owner) return;
      if (result.status === "paid") {
        soloConfirmedPayout = result.payout;
        commitSoloRun(finishSoloRun(run));
        metaRuntime.state = loadMetaState(metaRuntime.storage);
        renderMainMenu(menuRuntime);
      }
      presentSoloRun();
      if (result.status === "conflict") {
        matchRuntime.actionStatus.hidden = false;
        matchRuntime.actionStatus.textContent = soloRunText("conflict");
      }
    } finally { soloActionPending = false; }
  };
  const resumeSoloRun = async (): Promise<void> => {
    if (!soloRun || soloRun.owner !== progressStorage.owner) return;
    const run = soloRun;
    if (!portalStoragePersistent && !soloSessionOnly) retryPortalWrites();
    const receipt = soloSessionOnly ? { status: "unpaid" as const }
      : await progressStorage.lookupSoloRunSettlement(run.settlementId);
    if (!soloRun || run.runId !== soloRun.runId || run.owner !== progressStorage.owner) return;
    soloLookupPending = receipt.status === "pending";
    if (receipt.status === "paid") {
      soloConfirmedPayout = receipt.payout;
      if (run.phase !== "ended") commitSoloRun(finishSoloRun(run.phase === "ending" ? run : endSoloRun(run)));
      metaRuntime.state = loadMetaState(metaRuntime.storage);
      presentSoloRun(); return;
    }
    if (soloLookupPending) { presentSoloRun(); return; }
    if (run.phase === "ending") await settleSoloRun();
    else if (run.phase === "preparing-stage") await prepareSoloRunBoard();
    else if (run.phase === "stage-result" || run.phase === "awaiting-card" || run.phase === "ended") presentSoloRun();
  };
  menuRuntime.onEndSoloRun = async () => {
    if (!soloRun || soloRun.phase === "ended") return;
    const openedAt = performance.now();
    menuRuntime.confirming = true;
    const confirmed = await confirmSoloRunEnd(app, soloRunPayout(soloRun));
    menuRuntime.confirming = false;
    menuRuntime.onResumeSoloConfirm?.(performance.now() - openedAt);
    if (!confirmed) return;
    await settleSoloRun();
    if (currentSoloRun()?.phase === "ended") await returnToMainMenu(menuRuntime);
  };
  I18nManager.subscribe(() => {
    if (PLATFORM.features.solo && gameModeRuntime?.mode === "stage" && soloRun && !matchRuntime.overlay.hidden && !matchRuntime.restarting) presentSoloRun();
  });
  const restartStageRun = async (): Promise<void> => {
    if (PLATFORM.features.solo) writeSoloCheckpoint(progressStorage.owner, null);
    // Reuse the same new-run transaction and readiness checks as the lobby.
    await menuRuntime.onStartMode("stage", 1);
    playtest?.retry();
    hideMainMenuAfterModeStart(menuRuntime);
  };
  setMatchOverHandler(turnRuntime, async (winner) => {
    const gameMode = gameModeRuntime?.mode ?? "hotseat";
    clearStageTip();
    // A settled stage can be reported again by a delayed callback; credit it once.
    if (gameMode === "stage" && matchRuntime.winner !== null) return;
    if (gameMode === "stage" && winner === "white" && !isMenuBlocking(menuRuntime) && !localBalancePreview) {
      playStageWinSound();
    }
    lockInputForMatchOver(inputRuntime);
    if (gameMode === "tutorial") {
      return;
    }
    if (gameMode === "stage" || gameMode === "hotseat" || gameMode === "online") {
      marketingRuntime.endMatch(winner, gameMode === "online" ? onlineRuntime?.mySide ?? "white" : "white");
    }
    const completedStage = gameModeRuntime?.stageNumber ?? 1;
    if (gameMode === "stage" && masteryRun?.eligible) playtest?.finish(winner === "white" ? "win" : winner === "black" ? "loss" : "draw");
    if (gameMode === "stage" && masteryRun?.eligible) recordStage(recap, progressStorage.owner, completedStage);
    if (PLATFORM.features.solo && gameMode === "stage" && soloRun && winner !== "white") {
      if (soloRun.phase !== "stage-ready") return;
      const remaining = countRemainingPieces(turnRuntime);
      commitSoloRun(recordSoloRunResult(soloRun, winner, undefined, {
        ownOut: 0, enemyOut: 0, forced: false, ...soloLastShot, observed: !!soloLastShot,
        ...(soloLastHumanShot && { humanShot: soloLastHumanShot }), remainingOwn: remaining.white, remainingEnemy: remaining.black,
      }));
      presentSoloRun(); return;
    }
    if (gameMode === "weekly" && weeklyRun) {
      const runAtResult = weeklyRun;
      const resultGeneration = weeklyRunGeneration;
      const definition = runAtResult.definition;
      const identity = "weekId" in definition ? definition.weekId : definition.localPracticeId;
      const definitionHash = "definitionHash" in definition ? definition.definitionHash : definition.localDefinitionHash;
      const recordView = weeklyChallengeStorage.view();
      const priorRecord = weeklyAccountAttempt ? recordView.snapshot?.records.current ?? null : recordView.localRecords.find((item) => item.identity === identity && item.definitionHash === definitionHash) ?? null;
      const weeklyOutcome = winner === "white" ? "white-win" : winner === "black" ? "black-win" : "draw";
      const resultAttempt = weeklyAccountAttempt ? recordView.snapshot?.activeAttempt : null;
      const stageResultEvent: WeeklyChallengeEvent | null = resultAttempt
        ? { clientEventId: crypto.randomUUID(), kind: "stage-result", stage: completedStage, outcome: weeklyOutcome } : null;
      const saveResult = async (): Promise<WeeklyChallengeAttemptWire | null> => {
        const attempt = weeklyChallengeStorage.view().snapshot?.activeAttempt;
        if (!stageResultEvent || !attempt || attempt.attemptId !== resultAttempt?.attemptId ||
            attempt.ownerFence !== resultAttempt.ownerFence || attempt.currentStage !== completedStage ||
            attempt.ownerSessionId !== weeklyChallengeStorage.clientSessionId ||
            resultGeneration !== weeklyRunGeneration || weeklyRunOwner !== weeklyChallengeStorage.owner) return null;
        const pending = { attemptId: attempt.attemptId, ownerFence: attempt.ownerFence, currentStage: completedStage, outcome: stageResultEvent.outcome };
        weeklyPendingResult = pending;
        try {
          const response = await weeklyChallengeStorage.append(attempt.attemptId, attempt.revision, [stageResultEvent]);
          return response?.ok && resultGeneration === weeklyRunGeneration ? response.data.snapshot : null;
        } finally {
          if (weeklyPendingResult === pending) weeklyPendingResult = null;
        }
      };
      const continueInPractice = async (): Promise<void> => {
        if (runAtResult.status === "playing") finishWeeklyStage(runAtResult, weeklyOutcome);
        weeklyChallengeStorage.updatePractice((saved) => Object.assign(saved, runAtResult));
        window.setTimeout(() => { void finish(); }, 0);
      };
      const finish = async (savedResult?: WeeklyChallengeAttemptWire): Promise<void> => {
        if (resultGeneration !== weeklyRunGeneration || weeklyRun !== runAtResult) return;
        const acked = await weeklySettlementAck; weeklySettlementAck = null;
        if (resultGeneration !== weeklyRunGeneration || weeklyRun !== runAtResult) return;
        if (acked === false) {
          showWeeklyRecovery(async () => {
            const saved = await acknowledgeWeeklyAction(weeklyPendingAction?.forced ?? false);
            if (saved) window.setTimeout(() => { void finish(); }, 0);
            return saved;
          }, continueInPractice);
          return;
        }
        if (weeklyAccountAttempt) {
          const updated = savedResult ?? await saveResult();
          if (resultGeneration !== weeklyRunGeneration || weeklyRun !== runAtResult) return;
          if (!updated) {
            showWeeklyRecovery(async () => {
              const retried = await saveResult();
              if (retried) window.setTimeout(() => { void finish(retried); }, 0);
              return !!retried;
            }, continueInPractice);
            return;
          }
          if (updated.status === "finished") weeklyResidentRuntime = false;
          runAtResult.stage = updated.currentStage;
          runAtResult.score = { ...updated.score };
          runAtResult.cards = { ...updated.boundaryCheckpoint.cards };
          runAtResult.stageOwnTurns = updated.acknowledgedStageOwnTurns;
          runAtResult.pendingOffer = updated.boundaryCheckpoint.pendingOffer ? { ...updated.boundaryCheckpoint.pendingOffer, choices: [...updated.boundaryCheckpoint.pendingOffer.choices] } : null;
          runAtResult.status = updated.status === "awaiting-card" ? "awaiting-card" : updated.status === "finished" ? "finished" : "ready-for-stage";
          runAtResult.endedBy = updated.endedBy === "terminated" ? null : updated.endedBy;
        } else if (runAtResult.status === "playing") {
          finishWeeklyStage(runAtResult, weeklyOutcome);
          weeklyChallengeStorage.updatePractice((saved) => Object.assign(saved, runAtResult));
        }
        const offer = runAtResult.pendingOffer;
        const cards = offer ? offer.choices.map((id) => UPGRADE_CARDS.find((card) => card.id === id)).filter((card): card is (typeof UPGRADE_CARDS)[number] => card !== undefined) : [];
        let pendingCardPickEvent: WeeklyChallengeEvent | null = null;
        const choose = offer ? async (cardId: CardId): Promise<void> => {
          if (PLATFORM.id === "poki") await gameplay.beforeNewMatch();
          if (weeklyAccountAttempt) {
            const attempt = weeklyChallengeStorage.view().snapshot?.activeAttempt;
            if (!attempt) throw new Error("Weekly attempt is unavailable.");
            if (pendingCardPickEvent?.kind === "card-pick" && pendingCardPickEvent.cardId !== cardId) throw new Error("A different weekly card selection is already pending.");
            const event: WeeklyChallengeEvent = pendingCardPickEvent ?? { clientEventId: crypto.randomUUID(), kind: "card-pick", completedStage, offerId: offer.offerId, cardId };
            pendingCardPickEvent = event;
            const response = await weeklyChallengeStorage.append(attempt.attemptId, attempt.revision, [event]);
            if (resultGeneration !== weeklyRunGeneration || weeklyRun !== runAtResult) throw new Error("Weekly run changed while saving the card.");
            if (!response?.ok) throw new Error(response?.code ?? "Weekly card save failed.");
            pendingCardPickEvent = null;
            const updated = response.data.snapshot;
            runAtResult.stage = updated.currentStage; runAtResult.score = { ...updated.score }; runAtResult.cards = { ...updated.boundaryCheckpoint.cards }; runAtResult.stageOwnTurns = 0; runAtResult.pendingOffer = null; runAtResult.status = "ready-for-stage";
          } else {
            pickWeeklyCard(runAtResult, cardId);
            weeklyChallengeStorage.updatePractice((saved) => Object.assign(saved, runAtResult));
          }
          restoreRunCardState(runCardState, runAtResult.cards);
          setStageNumber(gameModeRuntime!, runAtResult.stage);
          await resetBoard({ gameMode: "weekly", stageNumber: runAtResult.stage });
          gameplay.enter("weekly-card-next");
        } : null;
        const automaticAdvance = winner === "white" && completedStage < 10 && cards.length === 0;
        if (PLATFORM.id !== "poki" || !automaticAdvance) {
          showMatchResult(matchRuntime, winner, "weekly", completedStage, async () => returnToMainMenu(menuRuntime), cards, choose, () => returnToMainMenu(menuRuntime));
          appendWeeklyChallengeResult(matchRuntime.resultDetails, runAtResult.score, priorRecord, weeklyAccountAttempt ? "account" : "practice");
        }
        if (automaticAdvance) {
          if (!weeklyAccountAttempt) runAtResult.stage = completedStage + 1;
          runAtResult.stageOwnTurns = 0; runAtResult.status = "ready-for-stage";
          setStageNumber(gameModeRuntime!, runAtResult.stage);
          await resetBoard({ gameMode: "weekly", stageNumber: runAtResult.stage });
          hideMatchResult(matchRuntime);
        }
      };
      void finish();
      return;
    }
    if (gameMode === "stage" && winner === "white" && questRun) {
      if (!tuningIsDefault()) questRun.eligible = false;
      if (questRun.eligible) {
        const context = questStorage.captureContext();
        if (context) questStorage.enqueue(makePveWinEvent(PLATFORM.features.solo && soloRun ? soloRun.runId : questRun.runId, completedStage, context.periods, context.occurredAt));
      }
    }
    if (gameMode === "stage" && winner === "white" && masteryRun) {
      if (!tuningIsDefault()) masteryRun.eligible = false;
      if (masteryRun.eligible && masteryRun.enemyFalls.size > 0) addMasteryItems(recordMasteryPveVictory(progressStorage, {
        eventId: masteryRun.eventId,
        templateId: STAGE_TEMPLATE_IDS[completedStage] ?? `stage-${completedStage}:v1`,
        enemyPieceIds: [...masteryRun.enemyFalls],
        playerEnemyPieceIds: [...masteryRun.playerEnemyFalls],
        ownFallCount: masteryRun.ownFalls.size,
      }).items);
    }
    if (masteryRun) {
      masteryRun.banner.eligible &&= masteryRun.eligible && tuningIsDefault();
      finishBannerMatch(progressStorage, masteryRun.banner, masteryRun.eventId, gameMode === "stage" && winner === "white");
    }
    const openAllMastery = () => openMasteryBook(app, progressStorage, () => { void returnToMainMenu(menuRuntime); });
    if (PLATFORM.features.solo && gameMode === "stage" && soloRun) {
      if (soloRun.phase !== "stage-ready") return;
      commitSoloRun(recordSoloRunResult(soloRun, winner, undefined, soloLastShot));
      if (winner === "white" && completedStage === 1 && !soloSessionOnly) {
        recordStageOneSurvivorsBest(soloRun.owner, countRemainingPieces(turnRuntime).white);
      }
      restoreSoloBoundary();
      saveMaxClearedStage(metaRuntime.storage, completedStage);
      if (currentSoloRun()?.phase === "ending") void settleSoloRun();
      else presentSoloRun();
      if (!soloLastShot?.byAI && shotResult.textContent) matchRuntime.winnerHeading.after(shotResult);
      return;
    }
    const showSaveRetry = (retry: () => Promise<void>, label: string): void => {
      showMatchResult(matchRuntime, winner, "stage", completedStage, retry);
      matchRuntime.menuButton.hidden = true;
      matchRuntime.restartButton.textContent = label;
      matchRuntime.actionStatus.hidden = false;
      matchRuntime.actionStatus.textContent = soloRunText("saveFailed");
    };
    if (gameMode === "stage") {
      if (winner === "white") {
        recordStageRunClear(stageRunPoints, completedStage);
        saveMaxClearedStage(metaRuntime.storage, completedStage);
      }
      const completedRun =
        winner === "white" &&
        completedStage === STAGE_RUN_LENGTH;
      if (winner !== "white" || completedRun) {
        const settle = async (): Promise<void> => {
          if (webRecovery) matchRuntime.winner = winner;
          if (webRecovery && !await closeWebRun()) {
            // Another attempt must not credit points while the old board is still resumable.
            showSaveRetry(settle, soloRunText("settlementRetry"));
            return;
          }
          if (PLATFORM.features.solo) writeSoloCheckpoint(progressStorage.owner, null);
          const payout = settleStageRunPoints(
            metaRuntime,
            stageRunPoints,
          );
          renderMainMenu(menuRuntime);
          menuRuntime.returnButton.hidden = true;
          if (!PLATFORM.features.solo) void AdManager.showBanner();
          showStageRunResult(
            matchRuntime,
            completedStage,
            payout,
            completedRun,
            () => returnToMainMenu(menuRuntime, true),
            winner,
            restartStageRun,
          );
          appendRecap(matchRuntime.resultDetails, completedStage, runCardState, recap,
            winner !== "white" && soloLastShot ? { ...soloLastShot, winner } : undefined);
          if (!PLATFORM.features.solo) {
            appendMasteryResult(matchRuntime.resultDetails, recentMasteryItems, openAllMastery);
            appendQuestResult(matchRuntime.resultDetails, questResultBaseline, questStorage, () => openQuestBook(app, questStorage));
          }
        };
        void settle();
        return;
      }
    }
    const restartAfterResult = async (): Promise<void> => {
      if (gameMode === "online") {
        return;
      }
      if (PLATFORM.id === "poki") await gameplay.beforeNewMatch();
      if (gameMode !== "stage") {
        await resetBoard();
        marketingRuntime.startLocalMatch(gameMode);
        gameplay.enter("match-restart");
        return;
      }
      // Reuse the new-run transaction, including points/cards and failure rollback.
      if (gameModeRuntime === null) return;
      await switchGameMode(gameModeRuntime, "stage", true, 1);
      gameplay.enter("stage-restart");
      marketingRuntime.startLocalMatch("stage", 1);
    };
    const upgradeCards =
      gameMode === "stage" &&
      winner === "white" &&
      shouldOfferStageClearCards(completedStage)
        ? drawUpgradeCards(
            completedStage,
            runCardState,
            tuningRuntime.settings.cardEffectScale,
            recap.id,
          )
        : [];
    const selectUpgradeCard =
      gameMode === "stage" &&
      winner === "white" &&
      shouldOfferStageClearCards(completedStage)
        ? async (cardId: CardId): Promise<void> => {
            if (webRecovery && soloRun?.phase === "awaiting-card") {
              return advanceWithCard(soloRun, cardId);
            }
            if (PLATFORM.id === "poki") await gameplay.beforeNewMatch();
            const previousStage =
              gameModeRuntime?.stageNumber ?? completedStage;
            const previousCards = cloneRunCardState(runCardState);
            applyCardPick(
              runCardState,
              cardId,
              tuningRuntime.settings.cardEffectScale,
            );
            const nextStage = completedStage + 1;
            if (gameModeRuntime !== null) {
              setStageNumber(gameModeRuntime, nextStage);
            }
            try {
              await resetBoard({
                gameMode: "stage",
                stageNumber: nextStage,
              });
              if (PLATFORM.features.solo) writeSoloCheckpoint(progressStorage.owner, {
                stage: nextStage, metaPoints: metaRuntime.state.points, cards: cloneRunCardState(runCardState), points: { ...stageRunPoints },
              });
              gameplay.enter("stage-card-next");
              marketingRuntime.upgrade(completedStage, true);
              marketingRuntime.startLocalMatch("stage", nextStage);
            } catch (error: unknown) {
              restoreRunCardState(runCardState, previousCards);
              if (gameModeRuntime !== null) {
                setStageNumber(gameModeRuntime, previousStage);
              }
              throw error;
            }
          }
        : null;
    if (selectUpgradeCard && upgradeCards.length) {
      if (webRecovery && soloRun?.phase === "stage-ready" && soloRun.stage === completedStage && masteryRun?.eligible) {
        const offer = recordSoloRunResult(soloRun, "white", upgradeCards.map(card => card.id));
        matchRuntime.winner = winner;
        const saving = commitSoloRun(offer);
        if (saving) {
          await saving;
          if (soloRun !== offer) return;
          if (!soloSaved) {
            const label = I18nManager.t("tier.retry");
            const retry = async (): Promise<void> => {
              await commitSoloRun(offer);
              if (soloSaved) presentSoloRun();
              else showSaveRetry(retry, label);
            };
            showSaveRetry(retry, label);
            return;
          }
        }
      }
      showStageOffer(completedStage, runCardState, upgradeCards, selectUpgradeCard, null);
    } else {
      showMatchResult(matchRuntime, winner, gameMode, completedStage, restartAfterResult, [], null,
        gameMode === "hotseat" || gameMode === "online" || (gameMode === "stage" && winner === "black") ? () => returnToMainMenu(menuRuntime, true) : null,
        gameMode === "online" ? onlineRuntime?.mySide ?? null : null);
    }
    if (gameMode === "stage" && !soloLastShot?.byAI && shotResult.textContent) matchRuntime.winnerHeading.after(shotResult);
    if (gameMode === "stage" && !PLATFORM.features.solo) {
      const progress = document.createElement("div");
      progress.className = "stage-progress";
      (upgradeCards.length ? matchRuntime.cardChoices : matchRuntime.resultDetails).append(progress);
      appendMasteryResult(progress, recentMasteryItems, openAllMastery);
      appendQuestResult(progress, questResultBaseline, questStorage, () => openQuestBook(app, questStorage));
    }
    if (gameMode === "online") {
      appendQuestResult(matchRuntime.resultDetails, questResultBaseline, questStorage, () => openQuestBook(app, questStorage));
      onlineResignButton.hidden = true;
      void recordOnlineMatchSettlement(winner);
      renderRematchControls(
        onlineRuntime?.getRematchStatus() ?? null,
      );
    }
    if (!PLATFORM.features.solo) void AdManager.showBanner();
  });
  let gameLoopStarted = false;
  const ensureGameLoopStarted = (): void => {
    if (gameLoopStarted || gameModeRuntime === null) {
      return;
    }
    startGameLoop(
      sceneRuntime,
      physicsRuntime,
      aimRuntime,
      inputRuntime,
      turnRuntime,
      aiRuntime,
      gameModeRuntime,
      tuningRuntime,
      (now, frameDelta) => {
        minSizeNotice.update();
        marketingRuntime.frame?.(now, frameDelta > 0 && !minSizeNotice.shown && !document.hidden && !onlineConnectionBlocked &&
          !isMenuBlocking(menuRuntime) && !gameModeRuntime?.switching && matchRuntime.overlay.hidden && !isAdActive());
        turnHud.update(now, frameDelta);
        const ready = !inputRuntime.policy.isInputBlocked() && turnRuntime.phase === "ready";
        const selectedBinding = ready ? physicsRuntime.pieces.get(aimRuntime.selectedPieceId ?? "") : undefined;
        if (selectedBinding?.instance.side === "white") clearStageTip();
        const knight = gameModeRuntime!.mode === "stage" && (inputRuntime.mode !== "classic" || aimRuntime.activeAim) &&
          selectedBinding?.instance.side === "white" &&
          selectedBinding.instance.type === "Knight" ? selectedBinding.instance.id : undefined;
        if (knight !== selectedKnight) {
          selectedKnight = knight;
          jumpCue = !!knight && firstCue("knight_jump");
          label.textContent = uiText(jumpCue ? "jumpShot" : "power");
        }
        let openingPower = 0;
        if (firstPull) {
          const aim = aimRuntime.activeAim;
          const piece = selectedBinding?.instance;
          const straight = !aim?.normalizedPower || aim.direction.z > .9998;
          // A vertical pull no longer follows the file after the player orbits the board.
          const show = ready && openingGuideActive();
          const targetPower = piece && openingPowerFor(piece.id);
          if (!show || piece?.side !== "white" || !aim) {
            if (show && showOpeningPair) openingPower = 38;
            showFirstPull("");
          } else if (!targetPower) {
            showFirstPull(straight ? "angle" : "");
          } else {
            openingPower = targetPower;
            // Outside the straight pull, point the hand back toward the file.
            const arrow = straight ? "" : aim.direction.z <= 0 ? "↓" :
              aim.direction.dot(aim.basis.right) > 0 ? "→" : "←";
            showFirstPull(String(openingPower), arrow);
          }
        }
        tutorialManager.updateInputGuide(inputRuntime, openingPower);
        pieceIdentity.update(selectedBinding?.instance.type ?? null, gameModeRuntime!.mode,
          aimParametersRuntime.strikePointOverride !== null,
          selectedBinding ? turnRuntime.kingSpecialUsed[selectedBinding.instance.side] : false,
          turnRuntime.promotionEnabled !== false);
        if (cardHintPiece && selectedBinding?.instance.id !== cardHintPiece) {
          cardHintPiece = null;
          cardHintLine.hidden = true;
        }
        if (selectedBinding?.instance.side === "white" && gameModeRuntime!.mode === "stage" &&
            soloRun?.phase === "stage-ready" && soloRun.stage === gameModeRuntime!.stageNumber && soloRun.pendingCardHint) {
          const cardId = soloRun.pendingCardHint;
          const card = UPGRADE_CARDS.find(candidate => candidate.id === cardId)!;
          const { type } = selectedBinding.instance;
          const value = cardId === "force" ? getMaxLaunchSpeed("stage", type, tuningRuntime.settings.maxLaunchSpeed) *
            launchSpeedMultiplier(selectedBinding.instance.id)
            : cardId === "weight" ? selectedBinding.body.mass()
            : cardId === "size" || (cardId === "giantPawn" && type === "Pawn") ? selectedBinding.uniformScale : null;
          const stat = value === null ? "" : soloRunText(cardId === "force" ? "speedAtFull" : cardId === "weight" ? "appliedMass" : "appliedSize",
            { value: new Intl.NumberFormat(I18nManager.getLanguage(), { maximumSignificantDigits: 4 }).format(value) });
          const effect = presentCard(card, I18nManager.getLanguage()).effect;
          cardHintLine.textContent = [I18nManager.t(`cards.${cardId}_name`), stat || effect].join(" · ");
          cardHintPiece = selectedBinding.instance.id;
          cardHintLine.hidden = false;
          commitSoloRun(acknowledgeSoloCardHint(soloRun));
        }
        if (inputRuntime.activePointerId !== null) pieceIdentity.element.open = false;
        playerBanners.update();
        const weeklyVisible = gameModeRuntime?.mode === "weekly" && weeklyRun !== null && !isMenuBlocking(menuRuntime) && !gameModeRuntime.switching && turnRuntime.phase !== "match-over" && !weeklyRecoveryVisible;
        if (weeklyRun && weeklyVisible) {
          if (weeklyHudLanguage !== I18nManager.getLanguage()) {
            weeklyHudLanguage = I18nManager.getLanguage();
            weeklyHudCopy = weeklyChallengeCopy();
          }
          const c = weeklyHudCopy;
          weeklyHud.update({
            visible:true, source:weeklyAccountAttempt ? "account" : "practice", stage:weeklyRun.stage,
            completedStages:weeklyRun.score.completedStages, completedStageOwnTurns:weeklyRun.score.completedStageOwnTurns,
            status:weeklyRun.status === "ready-for-stage" ? "playing" : weeklyRun.status,
            saveState:!weeklyAccountAttempt ? "none" : weeklySaveError ? "error" : weeklySavePending || weeklyActionPendingCount > 0 || !!weeklyPendingAction || !!weeklyPendingAckEvent ? "pending" : "none",
          }, {title:c.title,account:c.account,practice:c.practiceStatus,playing:c.playing,choosing:c.choosing,finished:c.finished,allCleared:c.allCleared,score:c.hudScore,pending:c.pendingStatus,error:c.errorStatus});
        } else if (!weeklyHud.element.hidden) weeklyHud.element.hidden = true;
        sceneRuntime.scene.onAfterRender = () => {
          if (!activePuzzle || gameModeRuntime?.mode !== "puzzle") return;
          puzzleUI?.updateMarkers(activePuzzle.pieces.flatMap((piece) => {
            const binding = physicsRuntime.pieces.get(piece.id);
            const mesh = sceneRuntime.pieceMeshes.get(piece.id);
            if (!binding || !mesh?.visible || (!piece.protected && !activePuzzle!.required.requiredFallIds.includes(piece.id))) return [];
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            const projected = mesh.geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(mesh.matrixWorld).project(sceneRuntime.camera);
            if (projected.z < -1 || projected.z > 1) return [];
            return [{ id: piece.id, x: (projected.x + 1) / 2, y: (1 - projected.y) / 2,
              role: piece.protected ? "protect" as const : "target" as const, label: "" }];
          }), sceneRuntime.renderer.domElement);
        };
        onlineRuntime?.update(now);
        onlineSelfTestRuntime?.updatePeers(now);
      },
      () => onlineRuntime?.getDebugStatus() ?? null,
      () => onlineRuntime?.shouldStepPhysics() ?? true,
      () => onlineSelfTestRuntime?.stepPeers(),
      {
        isActive: () => !isMenuBlocking(menuRuntime) && !gameModeRuntime?.switching && !localBalancePreview,
        onRingOut: (side) => {
          if (side === "black" && gameModeRuntime?.mode === "stage" && soloPendingHumanShot &&
            masteryRun?.eligible && !masteryRun.automaticLaunchActive) {
            playtest?.out();
            marketingRuntime.ringout();
          }
          const mine = gameModeRuntime?.mode === "online" ? onlineRuntime?.mySide :
            gameModeRuntime?.mode === "hotseat" ? turnRuntime.currentSide : "white";
          // The turn already records each live removal before this callback and resets on launch.
          const lost = turnRuntime.settlementRemovedPieces.filter(piece => piece.side === side).length;
          playRingOutSound(side === mine, lost, gameModeRuntime?.mode === "stage" && !!soloPendingHumanShot);
          playerBanners.pieceRemoved(side, lost);
        },
      },
      () => (menuRuntime.visible || menuRuntime.confirming || minSizeNotice.shown) && !localBalancePreview && onlineRuntime === null && onlineSelfTestRuntime === null,
    );
    gameLoopStarted = true;
  };
  startModeAction = async (
    mode,
    selectedStage,
    tutorialType = "basic",
    mapId,
    newSoloRun = false,
  ): Promise<void> => {
    if (PLATFORM.id === "crazygames" && mode !== "tutorial" && mode !== "stage" && mode !== "online") return;
    if (progressReadPractice && mode === "online") return;
    if (!PLATFORM.features.online && mode === "online") return;
    if (gameModeRuntime === null) {
      throw new Error("대전 모드 상태가 준비되지 않았습니다.");
    }
    if (PLATFORM.features.solo && mode === "stage") {
      if (soloActionPending) throw new Error(soloRunText("preparing"));
      if (soloRun?.phase === "ending") {
        await resumeSoloRun();
        if (!newSoloRun) return;
        if (currentSoloRun()?.phase !== "ended") return;
      }
      if (soloRun && soloRun.phase !== "ended" && (newSoloRun || soloRun.stage !== (selectedStage ?? soloRun.stage))) {
        const confirmed = await confirmSoloRunEnd(app, soloRunPayout(soloRun));
        if (!confirmed) throw new DOMException("Cancelled", "AbortError");
        await settleSoloRun();
        if (currentSoloRun()?.phase !== "ended") return;
      }
      if (!soloRun || soloRun.phase === "ended") {
        soloConfirmedPayout = undefined;
        commitSoloRun(createSoloRun(progressStorage.owner, selectedStage ?? 1));
      }
      selectedStage = currentSoloRun()!.stage;
    }
    const nextHotseatMapId = mapId ?? selectedHotseatMapId;
    if (mode === "hotseat" && !getHotseatMap(nextHotseatMapId)) {
      throw new Error(`Unknown hotseat map: ${nextHotseatMapId}`);
    }
    if (!PLATFORM.features.solo) void AdManager.hideBanner();
    if (PLATFORM.features.online && mode === "online") {
      onlineSelfTestRuntime?.destroy();
      const { createOnlineRuntime } = await import("./online");
      const { openFriendlyLobby } = await import("./friendly-lobby");
      const { openFriendsModal } = await import("./friends-modal");
      let portalInvite = false;
      if (PLATFORM.id === "crazygames" || PLATFORM.id === "itch") {
        const invites = await import("./crazygames-multiplayer");
        if (PLATFORM.id === "crazygames") await invites.prepareLaunchInvite();
        portalInvite = invites.hasLaunchInvite();
      }
      const itchRankedMember = PLATFORM.id === "itch"
        && await isCurrentRankedMember(getSupabaseClient(), menuRuntime.userProfile);

      const session = await new Promise<{
        transport: OnlineTransport;
        mySide: PieceSide;
        matchId: string;
        rejoining: boolean;
        opponent: { id: string; nickname: string; mmr: number } | null;
        myProfile: UserProfile | null;
        finishLobby: () => void;
        strategyDeck?: import("./strategy-deck").StrategyDeck | null;
      }>((resolve, reject) => {
        const openFriendly = async () => {
          try {
            const member = PLATFORM.id !== "crazygames" && progressStorage.owner !== null && progressStorage.owner === menuRuntime.userProfile?.id;
            const manualSession = await openFriendlyLobby(menuRuntime.overlay, member ? () => {
              void openFriendsModal(menuRuntime.overlay, menuRuntime.userProfile, {
                onStartFriendlyMatch: (friend, roomId, isHost) => {
                  void menuRuntime.onStartFriendlyMatch?.(friend, roomId, isHost);
                },
              });
            } : undefined);
            resolve({ transport: manualSession.link, mySide: manualSession.mySide, matchId: manualSession.matchId,
              rejoining: false, opponent: null, myProfile: null, strategyDeck: null, finishLobby: manualSession.finishLobby });
          } catch (error) { reject(error); }
        };
        if (portalInvite || (PLATFORM.id === "itch" && !itchRankedMember) || (!PLATFORM.features.solo && progressStorage.owner === null)) { void openFriendly(); return; }
        const matchUiContainer = document.createElement("div");
        menuRuntime.overlay.appendChild(matchUiContainer);

        const matchUi = new SupabaseMatchUi(
          matchUiContainer,
          {
            onMatchStarted: async (
              transport,
              mySide,
              matchId,
              opponent,
              myProfile,
              strategyDeck,
              matchMode,
            ) => {
              activeOnlineMatchMode = matchMode ?? "classic";
              resolve({
                transport,
                mySide,
                matchId,
                rejoining: false,
                opponent,
                myProfile,
                strategyDeck,
                finishLobby: () => {
                  matchUi.destroy();
                  matchUiContainer.remove();
                },
              });
            },
            onOpenManualP2P: async () => {
              matchUiContainer.remove();
              await openFriendly();
            },
            onPortalSignIn: active => { signingInForMatch = active; },
            onPortalProfileReady: (profile, player) => {
              if (profile.id === portalVerifiedProfile?.id) return true;
              // A successful retry can recover the same SDK user without an identity-change event.
              sessionStorage.setItem(pendingCrazyGamesQuickMatchKey, player);
              window.location.reload();
              return false;
            },
            onClose: () => {
              signingInForMatch = false;
              matchUiContainer.remove();
              reject(new DOMException("Online lobby closed", "AbortError"));
            },
          },
          menuRuntime.userProfile,
          menuRuntime.piecePreviewServices,
        );

        void matchUi.renderLobby();
      });

      activeMatchOpponent = session.opponent;
      activeMyProfile = session.myProfile;

      const rankedMode = activeOnlineMatchMode;
      const registerRankedMatch = async (matchId: string): Promise<void> => {
        // Manual/friendly P2P sessions have no ranked participants or settlement.
        if (!session.myProfile || !session.opponent) return;
        const client = getSupabaseClient();
        if (PLATFORM.id === "itch" && !await isCurrentRankedMember(client, session.myProfile)) throw new Error("Ranked account changed. Please sign in again.");
        if (!client) throw new Error("대전 등록에 필요한 서버 연결이 없습니다.");
        if (PLATFORM.id === "crazygames") {
          const { signInCrazyGames } = await import("./crazygames-auth");
          const { getCachedUser } = await import("./crazygames-sdk");
          const currentPortalId = getCachedUser()?.__dangerousUserId;
          const verified = await signInCrazyGames(client, false);
          if (!currentPortalId || !verified || verified.id !== session.myProfile.id
            || getCachedUser()?.__dangerousUserId !== currentPortalId) {
            throw new Error("CrazyGames ranked account changed. Please log in again.");
          }
        }
        await SupabaseMatchmaker.registerRankedMatch(client, {
          matchId, mode: rankedMode,
          whitePlayerId: session.mySide === "white" ? session.myProfile.id : session.opponent.id,
          blackPlayerId: session.mySide === "black" ? session.myProfile.id : session.opponent.id,
        });
      };

      onlineRuntime?.close();
      onlineRuntime = createOnlineRuntime(
        session.transport,
        turnRuntime,
        aimRuntime,
        session.mySide,
        {
          turnClock: turnHud,
          onDisconnected: showDisconnectOverlay,
          onReconnected: onOnlineRestored,
          onProtocolError: showProtocolErrorOverlay,
          onStateRestored: synchronizeOnlineSnapshotUi,
          onStrategyDecksReady: (whiteDeck, blackDeck) => {
            applyStrategyDecksToPhysics(physicsRuntime, whiteDeck, blackDeck);
          },
          prepareRematch: async (matchId) => {
            await registerRankedMatch(matchId);
            await resetBoard({
              gameMode: "online",
              stageNumber: 1,
            });
          },
          onRematchStateChange: renderRematchControls,
          onRematchStarted: (matchId) => {
            marketingRuntime.startOnlineMatch(matchId, !!session.myProfile && !!session.opponent, true);
            hideDisconnectOverlay();
            hideMatchResult(matchRuntime);
            renderRematchControls(null);
            onlineResignButton.hidden = false;
          },
          onResigned: async (resignedSide) => {
            marketingRuntime.endMatch(resignedSide === "white" ? "black" : "white", session.mySide, true);
            hideDisconnectOverlay();
            onlineResignButton.hidden = true;
            turnRuntime.phase = "match-over";
            lockInputForMatchOver(inputRuntime);
            const winner = resignedSide === "white" ? "black" : "white";

            showMatchResult(
              matchRuntime,
              winner,
              "online",
              1,
              async () => {},
              [],
              null,
              () => returnToMainMenu(menuRuntime, true),
              onlineRuntime?.mySide ?? null,
            );
            appendQuestResult(matchRuntime.resultDetails, questResultBaseline, questStorage, () => openQuestBook(app, questStorage));
            renderRematchControls(
              onlineRuntime?.getRematchStatus() ?? null,
            );

            await recordOnlineMatchSettlement(winner);
            if (!PLATFORM.features.solo) void AdManager.showBanner();
          },
        },
        {
          matchId: session.matchId,
          localStrategyDeck: session.strategyDeck,
          getLocalBannerTheme: () => getPlayerBannerTheme(progressStorage.owner !== null && progressStorage.owner === menuRuntime.userProfile?.id),
          getLocalDisplayName: () => session.opponent || (progressStorage.owner !== null && progressStorage.owner !== menuRuntime.userProfile?.id)
            ? null : menuRuntime.userProfile?.nickname ?? null,
          resolveOpponentCosmetics: () => readOpponentCosmetics(activeMatchOpponent?.id, progressStorage.owner !== null),
          onLocalLaunchAccepted: (event) => {
            if (event.side === session.mySide) marketingRuntime.firstShot("online");
            const type = physicsRuntime.pieces.get(event.pieceId)?.instance.type;
            if (event.side === session.mySide && isQuestPieceType(type) && tuningIsDefault()) {
              const context = questStorage.captureContext();
              if (context) questStorage.enqueue(makePieceLaunchEvent({ source: "online", matchId: event.matchId, turnIndex: event.turnIndex, pieceType: type }, context.periods, context.occurredAt));
            }
          },
        },
      );
      onlineResignButton.hidden = false;
      try {
        await registerRankedMatch(session.matchId);
        await switchGameMode(gameModeRuntime, "online", true);
        onlineRuntime.startMatch({ rejoining: session.rejoining });
        ensureGameLoopStarted();
        await onlineRuntime.waitUntilReady();
        marketingRuntime.startOnlineMatch(session.matchId, !!session.myProfile && !!session.opponent);
        session.finishLobby();
      } catch (error: unknown) {
        session.finishLobby();
        onlineRuntime.close();
        onlineRuntime = null;
        throw error;
      }
      return;
    }
    const awaitingWeeklyCard = mode === "weekly" && weeklyRun?.pendingOffer != null;
    if (PLATFORM.id === "poki" && !awaitingWeeklyCard) await gameplay.beforeNewMatch();
    onlineSelfTestRuntime?.destroy();
    onlineRuntime?.close();
    onlineRuntime = null;
    onlineResignButton.hidden = true;
    renderRematchControls(null);
    hideDisconnectOverlay();
    if (mode === "tutorial") {
      const step = selectedStage ?? 1;
      tutorialInputModeBeforeStart ??= inputRuntime.mode;
      tutorialManager.start(step, tutorialType, launchQuickIntro, launchPowerPractice);
      launchQuickIntro = false;
      launchPowerPractice = false;
      switchInputMode(inputRuntime, getTutorialInputMode(step, tutorialType), false);
    } else {
      tutorialManager.stop();
      if (tutorialInputModeBeforeStart !== null) {
        switchInputMode(inputRuntime, tutorialInputModeBeforeStart);
        tutorialInputModeBeforeStart = null;
      }
    }
    if (mode === "weekly" && !weeklyRun) throw new Error("Weekly challenge run is not prepared.");
    if (PLATFORM.features.solo && mode === "stage" && (selectedStage ?? 1) <= 3) switchInputMode(inputRuntime, "classic", false);
    // Saved results and card offers remain accessible even if a new board cannot be prepared.
    if (PLATFORM.features.solo && mode === "stage" && soloRun && soloRun.phase !== "stage-ready") {
      await resumeSoloRun();
      return;
    }
    if (webRecovery && mode === "stage" && soloRun) {
      if (soloRun.stage !== selectedStage) {
        const points = soloRunPayout(soloRun);
        if (!window.confirm(I18nManager.t(points ? "ingame.abandon_stage_points_desc" : "ingame.abandon_desc", { points }))) {
          throw new DOMException("Cancelled", "AbortError");
        }
      } else if (soloRun.phase === "awaiting-card") {
        restoreSoloBoundary();
        presentSoloRun();
        return;
      } else if (soloRun.phase === "preparing-stage") {
        await prepareSoloRunBoard();
        return;
      }
    }
    const previousHotseatMapId = selectedHotseatMapId;
    if (mode === "hotseat") selectedHotseatMapId = nextHotseatMapId;
    try {
      await switchGameMode(gameModeRuntime, mode, true, mode === "stage" || mode === "tutorial" || mode === "weekly" ? selectedStage ?? 1 : 1);
    } catch (error) {
      selectedHotseatMapId = previousHotseatMapId;
      throw error;
    }
    ensureGameLoopStarted();
    if (PLATFORM.features.solo && mode === "stage") await resumeSoloRun();
    // The web result button hides its old overlay only after this callback resolves.
    const newRun = mode === "stage" && !PLATFORM.features.solo && matchRuntime.restarting;
    if (!awaitingWeeklyCard && (matchRuntime.overlay.hidden || newRun)) {
      marketingRuntime.startLocalMatch(mode, gameModeRuntime.stageNumber);
      gameplay.enter("mode-start");
    }
  };

  const startPreparedWeeklyRun = async (run: WeeklyChallengePracticeRun, account: boolean): Promise<void> => {
    weeklyRunGeneration += 1; weeklyRun = run; weeklyAccountAttempt = account; weeklyRunOwner = account ? weeklyChallengeStorage.owner : null; weeklyResidentRuntime = true; weeklyActionPendingCount = 0; weeklyPendingAction = null; weeklyPendingAckEvent = null; weeklySettlementAck = null; weeklyRecoveryVisible = false;
    const runGeneration = weeklyRunGeneration;
    restoreRunCardState(runCardState, run.cards);
    await startModeAction!("weekly", run.stage);
    run.status = run.status === "ready-for-stage" ? "playing" : run.status;
    if (!account) weeklyChallengeStorage.updatePractice((saved) => Object.assign(saved, run));
    hideMainMenuAfterModeStart(menuRuntime);
    if (run.pendingOffer) {
      if (PLATFORM.id === "poki") clearFinishedMatchWork();
      const offer = run.pendingOffer;
      let pendingCardPickEvent: WeeklyChallengeEvent | null = null;
      const cards = offer.choices.map((id) => UPGRADE_CARDS.find((card) => card.id === id)).filter((card): card is (typeof UPGRADE_CARDS)[number] => card !== undefined);
      showMatchResult(matchRuntime, "white", "weekly", offer.completedStage, async () => returnToMainMenu(menuRuntime), cards, async (cardId) => {
        if (PLATFORM.id === "poki") await gameplay.beforeNewMatch();
        if (account) {
          const attempt = weeklyChallengeStorage.view().snapshot?.activeAttempt;
          if (!attempt) throw new Error("Weekly attempt is unavailable.");
          if (pendingCardPickEvent?.kind === "card-pick" && pendingCardPickEvent.cardId !== cardId) throw new Error("A different weekly card selection is already pending.");
          const event: WeeklyChallengeEvent = pendingCardPickEvent ?? { clientEventId: crypto.randomUUID(), kind: "card-pick", completedStage: offer.completedStage, offerId: offer.offerId, cardId };
          pendingCardPickEvent = event;
          const response = await weeklyChallengeStorage.append(attempt.attemptId, attempt.revision, [event]);
          if (runGeneration !== weeklyRunGeneration || weeklyRun !== run) throw new Error("Weekly run changed while saving the card.");
          if (!response?.ok) throw new Error(response?.code ?? "Weekly card save failed.");
          pendingCardPickEvent = null;
          const updated = response.data.snapshot; run.stage = updated.currentStage; run.cards = { ...updated.boundaryCheckpoint.cards }; run.pendingOffer = null; run.status = "playing";
        } else {
          pickWeeklyCard(run, cardId); weeklyChallengeStorage.updatePractice((saved) => Object.assign(saved, run)); run.status = "playing";
        }
        restoreRunCardState(runCardState, run.cards); setStageNumber(gameModeRuntime!, run.stage); await resetBoard({ gameMode: "weekly", stageNumber: run.stage });
        gameplay.enter("weekly-resumed-card");
      }, () => returnToMainMenu(menuRuntime));
    }
  };
  const runFromAccountBoundary = (): WeeklyChallengePracticeRun | null => {
    const view = weeklyChallengeStorage.view(), attempt = view.snapshot?.activeAttempt, definition = view.snapshot?.currentWeek;
    if (!attempt || !definition || attempt.definitionHash !== definition.definitionHash || attempt.ownerSessionId !== view.sessionId || !["ready-for-stage", "awaiting-card"].includes(attempt.status)) return null;
    const cp = attempt.boundaryCheckpoint;
    return { definition, stage: cp.boundary === "awaiting-card" ? cp.stageToPlay : attempt.currentStage, score: { ...attempt.score }, cards: { ...cp.cards }, stageOwnTurns: attempt.acknowledgedStageOwnTurns, pendingOffer: cp.pendingOffer ? { ...cp.pendingOffer, choices: [...cp.pendingOffer.choices] } : null, status: cp.boundary, endedBy: null };
  };
  weeklyUiActions = {
    retry: async () => { await weeklyChallengeStorage.refresh(); },
      practice: async (definition) => { const run = await weeklyChallengeStorage.ensurePractice(definition); await startPreparedWeeklyRun(run, false); },
      start: async () => { const response = await weeklyChallengeStorage.beginAccountAttempt(); if (!response?.ok) throw new Error(response?.code ?? "Unable to start weekly challenge."); const run = runFromAccountBoundary(); if (!run) throw new Error("Weekly boundary is unavailable."); await startPreparedWeeklyRun(run, true); },
      resume: async () => { const response = await weeklyChallengeStorage.control("resume"); if (!response?.ok) throw new Error(response?.code ?? "Unable to resume weekly challenge."); const run = runFromAccountBoundary(); if (!run) throw new Error("Weekly boundary is unavailable."); await startPreparedWeeklyRun(run, true); },
      takeover: async () => { const response = await weeklyChallengeStorage.control("takeover"); if (!response?.ok) throw new Error(response?.code ?? "Unable to take over weekly challenge."); const run = runFromAccountBoundary(); if (!run) throw new Error("Weekly boundary is unavailable."); await startPreparedWeeklyRun(run, true); },
      terminate: async () => { const response = await weeklyChallengeStorage.control("terminate"); if (!response?.ok) throw new Error(response?.code ?? "Unable to terminate weekly challenge."); },
  };

  const startDirectFriendlyMatch = async (
    roomId: string,
    isHost: boolean,
    opponent: { id: string; nickname: string; mmr: number },
  ): Promise<void> => {
    if (!PLATFORM.features.online || progressReadPractice) return;
    const sb = getSupabaseClient();
    if (!sb || !menuRuntime.userProfile || !gameModeRuntime || menuRuntime.busy) return;
    const { getFriendlyCopy } = await import('./friendly-copy');
    menuRuntime.busy = true;
    const connectionPanel = document.createElement('section');
    connectionPanel.className = 'online-lobby-panel';
    connectionPanel.setAttribute('role', 'dialog');
    connectionPanel.setAttribute('aria-modal', 'true');
    const connectionCard = document.createElement('div');
    connectionCard.className = 'online-lobby-card';
    const connectionStatus = document.createElement('p');
    connectionStatus.textContent = getFriendlyCopy('guest_connecting');
    const cancelConnection = document.createElement('button');
    cancelConnection.textContent = I18nManager.t('common.cancel');
    connectionCard.append(connectionStatus, cancelConnection);
    connectionPanel.append(connectionCard);
    app.append(connectionPanel);
    const matchmaker = new SupabaseMatchmaker(sb, menuRuntime.userProfile, 'classic');
    try {

    onlineSelfTestRuntime?.destroy();
    if (!PLATFORM.features.solo) void AdManager.hideBanner();
    if (PLATFORM.features.online) void SocialService.updateMyStatus("in_game");

    const { createOnlineRuntime } = await import("./online");

    const session = await new Promise<{
      transport: OnlineTransport;
      mySide: PieceSide;
      matchId: string;
      opponent: { id: string; nickname: string; mmr: number };
    }>((resolve, reject) => {
      cancelConnection.onclick = () => { matchmaker.cancel(); reject(new DOMException('Friendly connection cancelled', 'AbortError')); };

      void matchmaker.startDirectFriendlyMatch(
        roomId,
        isHost,
        opponent,
        (transport, mySide, matchId, opp) => {
          resolve({ transport, mySide, matchId, opponent: opp });
        },
        (err) => reject(err),
      ).catch(reject);
    });
    cancelConnection.disabled = true;

    activeMatchOpponent = session.opponent;
    // Friendly rooms have no ranked match settlement or ranked-win quest credit.
    activeMyProfile = null;
    activeOnlineMatchMode = "classic";

    onlineRuntime?.close();
    onlineRuntime = createOnlineRuntime(
      session.transport,
      turnRuntime,
      aimRuntime,
      session.mySide,
      {
        turnClock: turnHud,
        onDisconnected: showDisconnectOverlay,
        onReconnected: onOnlineRestored,
        onProtocolError: showProtocolErrorOverlay,
        onStateRestored: synchronizeOnlineSnapshotUi,
        onStrategyDecksReady: (whiteDeck, blackDeck) => {
          applyStrategyDecksToPhysics(physicsRuntime, whiteDeck, blackDeck);
        },
        prepareRematch: async () => {
          await resetBoard({
            gameMode: "online",
            stageNumber: 1,
          });
        },
        onRematchStateChange: renderRematchControls,
        onRematchStarted: (matchId) => {
          marketingRuntime.startOnlineMatch(matchId, false, true);
          hideDisconnectOverlay();
          hideMatchResult(matchRuntime);
          renderRematchControls(null);
          onlineResignButton.hidden = false;
        },
        onResigned: async (resignedSide) => {
          marketingRuntime.endMatch(resignedSide === "white" ? "black" : "white", session.mySide, true);
          hideDisconnectOverlay();
          onlineResignButton.hidden = true;
          turnRuntime.phase = "match-over";
          lockInputForMatchOver(inputRuntime);
          const winner = resignedSide === "white" ? "black" : "white";

          showMatchResult(
            matchRuntime,
            winner,
            "online",
            1,
            async () => {},
            [],
            null,
            () => returnToMainMenu(menuRuntime, true),
            onlineRuntime?.mySide ?? null,
          );
          appendQuestResult(matchRuntime.resultDetails, questResultBaseline, questStorage, () => openQuestBook(app, questStorage));
          renderRematchControls(onlineRuntime?.getRematchStatus() ?? null);
          await recordOnlineMatchSettlement(winner);
          if (PLATFORM.features.online) void SocialService.updateMyStatus("online");
          if (!PLATFORM.features.solo) void AdManager.showBanner();
        },
      },
      {
        matchId: session.matchId,
        localStrategyDeck: null,
        getLocalBannerTheme: () => getPlayerBannerTheme(progressStorage.owner !== null && progressStorage.owner === menuRuntime.userProfile?.id),
        resolveOpponentCosmetics: () => readOpponentCosmetics(activeMatchOpponent?.id, progressStorage.owner !== null),
        onLocalLaunchAccepted: (event) => {
          if (event.side === session.mySide) marketingRuntime.firstShot("online");
          const type = physicsRuntime.pieces.get(event.pieceId)?.instance.type;
          if (event.side === session.mySide && isQuestPieceType(type) && tuningIsDefault()) {
            const context = questStorage.captureContext();
            if (context) questStorage.enqueue(makePieceLaunchEvent({ source: "online", matchId: event.matchId, turnIndex: event.turnIndex, pieceType: type }, context.periods, context.occurredAt));
          }
        },
      },
    );

    onlineResignButton.hidden = false;
    await switchGameMode(gameModeRuntime, "online", true);
    onlineRuntime.startMatch({ rejoining: false });
    ensureGameLoopStarted();
    await onlineRuntime.waitUntilReady();
    marketingRuntime.startOnlineMatch(session.matchId);
    if (!isHost) marketingRuntime.inviteJoined(session.matchId);
    hideMainMenuAfterModeStart(menuRuntime);
    } catch (error) {
      matchmaker.cancel();
      if (PLATFORM.features.online) void SocialService.updateMyStatus('online');
      if (!(error instanceof Error && error.name === 'AbortError')) {
        const status = menuRuntime.overlay.querySelector<HTMLElement>('[data-menu-status]');
        if (status) status.textContent = getFriendlyCopy('peer_error');
        console.warn('Friendly connection failed', error);
      }
    } finally {
      connectionPanel.remove();
      menuRuntime.busy = false;
    }
  };

  menuRuntime.onStartFriendlyMatch = async (friend, roomId, isHost) => {
    await startDirectFriendlyMatch(roomId, isHost, {
      id: friend.id,
      nickname: friend.nickname,
      mmr: friend.classicMmr ?? 1000,
    });
  };

  reconnectButton.addEventListener("click", () => {
    if (!PLATFORM.features.online) return;
    if (onlineRuntime === null) {
      return;
    }
    reconnectButton.disabled = true;
    reconnectStatus.textContent = getRuntimeText("online.reconnect_exchanging_codes");
    const reconnectRuntime = onlineRuntime;
    const side = reconnectRuntime.mySide;
    const controller = new AbortController();
    reconnectLobby = controller;
    void import("./online")
      .then(async ({ openOnlineLobby }) => {
        if (controller.signal.aborted) return;
        const session = await openOnlineLobby(app, {
          matchId: reconnectRuntime.matchId,
          rejoining: true,
          signal: controller.signal,
        });
        try {
          if (controller.signal.aborted) {
            session.link.close();
            return;
          }
          if (session.mySide !== side) {
            session.link.close();
            throw new Error("재연결 진영은 기존 대국과 같아야 합니다.");
          }
          reconnectStatus.textContent = getRuntimeText("online.reconnect_syncing_state");
          await reconnectRuntime.replaceTransport(session.link);
        } finally {
          session.finishLobby();
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const fullError =
          error instanceof Error
            ? (error.stack ?? error.message)
            : String(error);
        console.error(fullError);
        reconnectStatus.textContent = uiText("connectionHelp");
      })
      .finally(() => {
        reconnectLobby = null;
        reconnectButton.disabled = false;
      });
  });
  abandonButton.addEventListener("click", () => {
    if (menuRuntime.visible || onlineRuntime === null) {
      onlineRuntime?.close();
      onlineRuntime = null;
      hideDisconnectOverlay();
      return;
    }
    hideDisconnectOverlay();
    marketingRuntime.abortMatch("disconnected");
    onlineRuntime.terminate();
    onlineResignButton.hidden = true;
    lockInputForMatchOver(inputRuntime);
    showDisconnectedMatchEnd(
      matchRuntime,
      () => returnToMainMenu(menuRuntime),
    );
  });
  returnToMenuAction = async (): Promise<void> => {
    clearShotResult();
    clearStageTip();
    marketingRuntime.abortMatch("menu_exit");
    if (gameModeRuntime?.mode === "stage") playtest?.finish("exit");
    weeklyHud.element.hidden = true;
    if (gameModeRuntime === null) {
      throw new Error("대전 모드 상태가 준비되지 않았습니다.");
    }
    if (PLATFORM.features.solo && gameModeRuntime.mode === "stage" && soloRun) {
      commitSoloRun(soloRun.phase === "stage-ready" ? acknowledgeSoloRetryPowerReminder(soloRun) : soloRun);
      setSoloRetryPowerReminder(inputRuntime, null);
      resetAiMatch(aiRuntime);
      lockInputForMatchOver(inputRuntime);
      turnRuntime.phase = "match-over";
    }
    if (PLATFORM.features.online) void SocialService.updateMyStatus("online");
    if (gameModeRuntime.mode === "weekly") {
      weeklyRunGeneration += 1;
      if (!weeklyAccountAttempt && weeklyRun) {
        weeklyRun.status = "finished"; weeklyRun.endedBy = "draw";
        weeklyChallengeStorage.updatePractice((saved) => Object.assign(saved, weeklyRun!));
      }
      weeklyResidentRuntime = false; weeklyRun = null; weeklyAccountAttempt = false; weeklyRunOwner = null; weeklyPendingAction = null; weeklyPendingAckEvent = null; weeklyRecoveryVisible = false;
    }
    onlineSelfTestRuntime?.destroy();
    onlineRuntime?.close();
    onlineRuntime = null;
    onlineResignButton.hidden = true;
    renderRematchControls(null);
    hideDisconnectOverlay();
    tutorialManager.stop();
    puzzleUI?.hide();
    if (tutorialInputModeBeforeStart !== null) {
      switchInputMode(inputRuntime, tutorialInputModeBeforeStart);
      tutorialInputModeBeforeStart = null;
    }
    puzzleTracker = null;
    puzzleAttempt = null;
    activePuzzle = null;
    puzzleInputBlocked = false;
    menuRuntime.returnButton.style.display = "";
    setPuzzleTuningLocked(tuningRuntime, false);
    restoreLocalTuningSettings(tuningRuntime);
    await switchGameMode(gameModeRuntime, "hotseat", true);
    hideMatchResult(matchRuntime);
    if (!PLATFORM.features.solo) void AdManager.showBanner();
  };
  confirmAbandonAction = async (): Promise<void> => {
    if (gameModeRuntime === null) {
      throw new Error("대전 모드 상태가 준비되지 않았습니다.");
    }
    clearStageTip();
    if (PLATFORM.features.solo && gameModeRuntime.mode === "stage" && soloRun) {
      await settleSoloRun();
      if (soloRun.phase === "ended") await returnToMainMenu(menuRuntime);
      return;
    }
    tutorialManager.stop();
    if (gameModeRuntime.mode === "online" && onlineRuntime) {
      onlineRuntime.resign();
    }
    if (gameModeRuntime.mode !== "stage") {
      await returnToMainMenu(menuRuntime);
      return;
    }
    const abandonedStage = gameModeRuntime.stageNumber;
    if (!await closeWebRun()) throw new Error(soloRunText("saveFailed"));
    playtest?.finish("exit");
    if (PLATFORM.features.solo) writeSoloCheckpoint(progressStorage.owner, null);
    marketingRuntime.endMatch("black", "white", true);
    discardStageRunPoints(stageRunPoints);
    turnRuntime.phase = "match-over";
    lockInputForMatchOver(inputRuntime);
    menuRuntime.returnButton.hidden = true;
    if (!PLATFORM.features.solo) void AdManager.showBanner();
    showStageRunResult(
      matchRuntime,
      abandonedStage,
      0,
      false,
      () => returnToMainMenu(menuRuntime),
      "black",
      restartStageRun,
      "forfeit",
    );
    if (masteryRun?.eligible) recordStage(recap, progressStorage.owner, abandonedStage);
    appendRecap(matchRuntime.resultDetails, abandonedStage, runCardState, recap);
    if (!PLATFORM.features.solo) appendMasteryResult(matchRuntime.resultDetails, recentMasteryItems, () => {
      openMasteryBook(app, progressStorage, () => { void returnToMainMenu(menuRuntime); });
    });
  };
  if (
    PLATFORM.features.debugTools && new URLSearchParams(window.location.search).get("replay") === "1"
  ) {
    const { createReplayDevelopmentRuntime } = await import(
      "./replay"
    );
    replayDevelopmentRuntime = createReplayDevelopmentRuntime(
      app,
      assets.meta,
      turnRuntime,
      {
        gameMode: gameModeRuntime.mode,
        initialSide: "white",
      },
    );
  }
  if (
    PLATFORM.features.debugTools && new URLSearchParams(window.location.search).get("net") === "1"
  ) {
    const { createNetDevelopmentRuntime } = await import("./net");
    createNetDevelopmentRuntime(app);
  }
  if (
    PLATFORM.features.debugTools && new URLSearchParams(window.location.search).get("online") ===
    "selftest"
  ) {
    const { createOnlineSelfTestRuntime } = await import(
      "./tools/online-selftest"
    );
    onlineSelfTestRuntime = createOnlineSelfTestRuntime({
      assets,
      boardHalfExtent,
      async preparePageForSelfTest(): Promise<void> {
        if (gameModeRuntime === null) {
          throw new Error(
            "온라인 셀프테스트 대전 모드가 준비되지 않았습니다.",
          );
        }
        // 화면 보드는 fixed-step 시계만 제공하며 실제 셀프테스트 물리에는 참여하지 않는다.
        onlineRuntime?.close();
        onlineRuntime = null;
        await switchGameMode(
          gameModeRuntime,
          "online",
          true,
        );
      },
      ensureGameLoopStarted,
      finishMenuStart(): void {
        hideMainMenuAfterModeStart(menuRuntime);
      },
    });
    window.__onlineSelfTest = onlineSelfTestRuntime.api;
    console.info(
      "[온라인 셀프테스트] window.__onlineSelfTest.start() 호출 준비가 끝났습니다.",
    );
  }
  const updatePuzzleHud = (): void => {
    if (!activePuzzle || !puzzleAttempt) return;
    puzzleUI?.update({
      shotsRemaining: Math.max(0, activePuzzle.launchBudget - puzzleAttempt.launches),
      hintLevel: puzzleHintLevel,
    });
  };
  const startPuzzle = async (id: string, inputMode: InputMode = "billiards"): Promise<void> => {
    if (!progressStorage.ready) return;
    const puzzle = getPuzzleDefinition(id);
    if (!puzzle || !isPuzzleUnlocked(puzzleProgress, puzzle)) return;
    gameplay.leave("puzzle-new-attempt");
    puzzleInputBlocked = true;
    puzzleTracker = null;
    activePuzzle = puzzle;
    puzzleHintLevel = 0;
    puzzleFinished = false;
    puzzleQuestAttemptId = createQuestId();
    puzzleAttempt = {
      launches: 0, fallenIDs: [], contactEvents: [], protectedContactIDs: [],
      holeOutIDs: [], wallDestroyedCounts: {}, customHitUsed: false, rookShots: [],
    };
    applyPuzzleTuningDefaults(tuningRuntime);
    setPuzzleTuningLocked(tuningRuntime, true);
    try {
      await startModeAction!("puzzle");
      hideMainMenuAfterModeStart(menuRuntime);
      menuRuntime.returnButton.hidden = true;
      menuRuntime.returnButton.style.display = "none";
      hideMatchResult(matchRuntime);
      switchInputMode(inputRuntime, inputMode);
      const firstPlayer = puzzle.pieces.find((piece) => piece.side === "white");
      if (firstPlayer) selectPiece(inputRuntime, firstPlayer.id);
      puzzleTracker = new PuzzlePhysicsTracker(physicsRuntime);
      puzzleUI?.showPlaying(id, { shotsRemaining: puzzle.launchBudget, hintLevel: 0 });
    } catch (error) {
      console.error("퍼즐 시작 실패", error);
      await returnToMainMenu(menuRuntime);
      puzzleUI?.showResult(id, {
        success: false, objectiveMet: false, goldMet: false, medal: 0,
        failureCode: "data-error",
      });
    } finally {
      puzzleInputBlocked = false;
    }
  };
  const showPuzzleLibrary = async (): Promise<void> => {
    if (!progressStorage.ready) return;
    if (gameModeRuntime?.mode === "puzzle") await returnToMainMenu(menuRuntime);
    if (!PLATFORM.features.solo) await AdManager.hideBanner();
    puzzleUI?.showLibrary();
  };
  puzzleUI = new PuzzleUI(app, {
    puzzles: PUZZLE_CATALOG.map((puzzle, index) => ({
      id: puzzle.puzzleId, index: index + 1, chapter: puzzle.chapter,
      board: puzzle.pieces.map((piece) => ({
        id: piece.id, type: piece.type, color: piece.side,
        x: (piece.position.x + 1) / 2, y: (piece.position.z + 1) / 2,
        rotation: piece.pose === "prone" ? 90 : 0,
      })),
    })),
    progress: () => ({
      clearedIds: PUZZLE_CATALOG.filter((puzzle) => (getPuzzleProgress(puzzleProgress, puzzle.puzzleId, puzzle.revision)?.bestMedal ?? 0) > 0).map((puzzle) => puzzle.puzzleId),
      medals: Object.fromEntries(PUZZLE_CATALOG.map((puzzle) => [puzzle.puzzleId, getPuzzleProgress(puzzleProgress, puzzle.puzzleId, puzzle.revision)?.bestMedal ?? 0])),
    }),
    onStart: startPuzzle,
    onRetry: (id) => startPuzzle(id, inputRuntime.mode),
    onHint: (_id, level) => { puzzleHintLevel = Math.max(puzzleHintLevel, level) as 1 | 2; updatePuzzleHud(); },
    onLibrary: () => { void showPuzzleLibrary().catch((error) => console.error("퍼즐 목록 복귀 실패", error)); },
    onExit: () => {
      if (gameModeRuntime?.mode === "puzzle") void returnToMainMenu(menuRuntime).catch((error) => console.error("퍼즐 종료 실패", error));
      else {
        puzzleUI?.hide();
        if (!PLATFORM.features.solo) void AdManager.showBanner();
      }
    },
  });
  menuRuntime.onOpenPuzzles = () => { void showPuzzleLibrary().catch((error) => console.error("퍼즐 목록 열기 실패", error)); };
  onPuzzleLaunch = (request) => {
    if (!activePuzzle || !puzzleAttempt || !puzzleTracker || puzzleFinished) return;
    puzzleAttempt.launches += 1;
    const binding = physicsRuntime.pieces.get(request.pieceId);
    const position = binding?.body.worldCom();
    const customHit = !!position && Math.hypot(request.applicationPoint.x - position.x, request.applicationPoint.z - position.z) > 0.04;
    puzzleAttempt.customHitUsed ||= customHit;
    if (binding?.instance.type === "Rook") {
      puzzleAttempt.rookShots = [...(puzzleAttempt.rookShots ?? []), { pieceId: request.pieceId, centerHit: !customHit, power: request.normalizedPower }];
    }
    puzzleTracker.beginShot(request.pieceId, turnRuntime.physicsStepNumber, activePuzzle.pieces.filter((piece) => piece.protected).map((piece) => piece.id));
    updatePuzzleHud();
  };
  turnRuntime.onPuzzlePhysicsStep = (step) => {
    if (!activePuzzle || !puzzleAttempt || !puzzleTracker || puzzleAttempt.launches === 0 || puzzleFinished) return;
    const evidence = puzzleTracker.sample(step);
    appendPuzzlePhysicsEvidence(puzzleAttempt, {
      ...evidence,
      pieceContacts: evidence.pieceContacts.filter((event) => event.step === step),
      protectedPieceContacts: evidence.protectedPieceContacts.filter((event) => event.step === step),
      wallContacts: evidence.wallContacts.filter((event) => event.step === step),
      destroyedWalls: evidence.destroyedWalls.filter((event) => event.step === step),
      fallenPieces: evidence.fallenPieces.filter((event) => event.step === step),
    }, activePuzzle);
  };
  turnRuntime.onPuzzleSettled = () => {
    if (!activePuzzle || !puzzleAttempt || !puzzleTracker || puzzleFinished) return;
    puzzleAttempt.settled = true;
    const evaluation = evaluatePuzzleAttempt(activePuzzle, puzzleAttempt);
    if (evaluation.status === "success" || evaluation.status === "failed") {
      puzzleFinished = true;
      turnRuntime.phase = "match-over";
      lockInputForMatchOver(inputRuntime);
      puzzleProgress = applyPuzzleEvaluation(puzzleProgress, activePuzzle, evaluation, {
        launches: puzzleAttempt.launches, hintsUsedThisAttempt: puzzleHintLevel,
        customHitUsed: puzzleAttempt.customHitUsed,
      }).store;
      savePuzzleProgress(puzzleProgress);
      if (evaluation.status === "success" && masteryRun) {
        if (!tuningIsDefault()) masteryRun.eligible = false;
        if (masteryRun.eligible) addMasteryItems(recordMasteryPuzzle(progressStorage, {
          eventId: `${masteryRun.eventId}:puzzle`.slice(0, 96), puzzleId: activePuzzle.puzzleId,
          revision: activePuzzle.revision, gold: evaluation.medal === 3,
        }).items);
      }
      if (evaluation.status === "success" && questRun && puzzleQuestAttemptId && isQuestPuzzleId(activePuzzle.puzzleId)) {
        if (!tuningIsDefault()) questRun.eligible = false;
        if (questRun.eligible && (evaluation.medal === 1 || evaluation.medal === 2 || evaluation.medal === 3)) {
          const context = questStorage.captureContext();
          if (context) questStorage.enqueue(makePuzzleClearEvent(puzzleQuestAttemptId, activePuzzle.puzzleId, activePuzzle.revision, evaluation.medal, context.periods, context.occurredAt));
        }
      }
      puzzleUI?.showResult(activePuzzle.puzzleId, {
        success: evaluation.status === "success", objectiveMet: evaluation.requiredComplete,
        goldMet: evaluation.medal === 3, medal: evaluation.medal,
        failureCode: evaluation.failureReasons[0]?.code,
      });
      const puzzleResultBody = app.querySelector<HTMLElement>(".puzzle-ui-result-card .puzzle-ui-body");
      if (puzzleResultBody) appendMasteryResult(puzzleResultBody, recentMasteryItems, () => {
        openMasteryBook(app, progressStorage, () => { void showPuzzleLibrary(); });
      });
      if (puzzleResultBody) appendQuestResult(puzzleResultBody, questResultBaseline, questStorage, () => {
        openQuestBook(app, questStorage);
      });
    } else {
      const nextPlayer = activePuzzle.pieces.find((piece) => piece.side === "white" && physicsRuntime.pieces.has(piece.id));
      if (nextPlayer) selectPiece(inputRuntime, nextPlayer.id);
      updatePuzzleHud();
    }
  };
  if (PLATFORM.id === "poki") {
    await AdManager.init();
    loadingFinished();
  }
  if (PLATFORM.features.solo) loadingFinished();
  menuRuntime.onOpenFirstFlick = async () => {
    launchQuickIntro = true;
    try { await startLobbyMode(menuRuntime, "tutorial", 1, "basic"); }
    finally { launchQuickIntro = false; }
  };
  menuRuntime.onOpenPowerPractice = async () => {
    launchPowerPractice = true;
    try { await startLobbyMode(menuRuntime, "tutorial", 1, "basic"); }
    finally { launchPowerPractice = false; }
  };
  setMainMenuReady(menuRuntime, true);
  marketingRuntime.ready();
  if (localBalancePreview) {
    await switchGameMode(gameModeRuntime, "online", true);
    switchInputMode(inputRuntime, "classic");
    hideMainMenuAfterModeStart(menuRuntime);
    ensureGameLoopStarted();
    const previewStyle = document.createElement("style");
    previewStyle.textContent = ".turn-hud-timer-wrap{display:none!important}";
    app.append(previewStyle);
    const previewBar = document.createElement("div");
    previewBar.style.cssText = "position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:10000;padding:8px 12px;background:#202020;color:white;border-radius:6px;font-size:13px;white-space:nowrap";
    previewBar.append(`밸런스 체험 · 백/흑 번갈아 조작 · 일반 ${CLASSIC_MAX_LAUNCH_SPEED} / 나이트 ${CLASSIC_KNIGHT_MAX_LAUNCH_SPEED} · 마찰 ${physicsRuntime.boardCollider.friction().toFixed(2)} `);
    const restart = document.createElement("button");
    restart.textContent = "새 경기";
    restart.onclick = () => window.location.reload();
    previewBar.append(restart);
    app.append(previewBar);
  }
  tutorialManager.init(
    metaRuntime,
    async (nextStep) => {
      if (gameModeRuntime !== null) {
        setStageNumber(gameModeRuntime, nextStep);
        await resetBoard({
          gameMode: "tutorial",
          stageNumber: nextStep,
        });
        switchInputMode(inputRuntime, getTutorialInputMode(nextStep, tutorialManager.tutorialType), false);
      }
    },
    async (destination) => {
      if (destination === "stage") await startLobbyMode(menuRuntime, "stage", 1);
      else if (destination === "power") await menuRuntime.onOpenPowerPractice?.();
      else if (destination === "opening") await menuRuntime.onOpenFirstFlick?.();
      else await returnToMainMenu(menuRuntime);
    },
  );
  if (PLATFORM.id !== "poki" && !PLATFORM.features.solo) await AdManager.init();
  if (!PLATFORM.features.solo) await AdManager.showBanner();

  if (PLATFORM.features.online && !PLATFORM.features.solo) SocialService.setChallengeHandler((challenge) => {
      if (!menuRuntime.visible || menuRuntime.busy || progressStorage.owner !== menuRuntime.userProfile?.id) return;
      openChallengeReceivedModal(challenge, {
        onAccept: (req) => {
          void startDirectFriendlyMatch(req.roomId, false, {
            id: req.challengerId,
            nickname: req.challengerNickname,
            mmr: req.challengerMmr,
          });
        },
        onReject: () => {},
      });
    });
  if (PLATFORM.features.online && !PLATFORM.features.solo && menuRuntime.userProfile && progressStorage.owner === menuRuntime.userProfile.id) SocialService.init(menuRuntime.userProfile);
  let hasIncomingMatch = false;
  if (!progressReadPractice && (PLATFORM.id === "crazygames" || PLATFORM.id === "itch") && PLATFORM.features.online) {
    const { prepareLaunchInvite, hasLaunchInvite } = await import("./crazygames-multiplayer");
    await prepareLaunchInvite();
    hasIncomingMatch = hasLaunchInvite();
    if (hasIncomingMatch) await startLobbyMode(menuRuntime, "online");
  }
  if (resumeQuickMatch && !hasIncomingMatch) {
    hasIncomingMatch = true;
    await startLobbyMode(menuRuntime, "online");
  }
  const returningToShop = menuRuntime.overlay.querySelector(".cosmetic-shop[open]");
  if (!hasIncomingMatch && !returningToShop && !localBalancePreview && !progressReadPractice &&
      menuRuntime.visible && !menuRuntime.busy && !document.querySelector("dialog[open]")) {
    await showPlayConsent();
  }
  if (!localBalancePreview && firstTutorialCandidate && !hasIncomingMatch && !returningToShop && shouldOpenFirstFlick && !(deviceRun && soloRun)) {
    // Invite/Instant Multiplayer take precedence even after the invite is consumed.
    localStorage.setItem("ca_logged_in_user", "true");
    if (!localStorage.getItem("ca_local_nickname")) localStorage.setItem("ca_local_nickname", "Player");
    await menuRuntime.onOpenFirstFlick();
  }
}

void bootstrap().catch(showStartupError);
