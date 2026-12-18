import type { PieceType } from "./config";
import { PLATFORM } from "./platform";
import { gameplay } from "./poki-sdk";
import { createPanelMotion, markMenuPressables } from './ui-motion';
import type { GameMode } from "./game-mode";
import { getMaxClearedStage, type MetaRuntime } from "./meta";
import { createPermanentResearchAdapter } from "./permanent-research-adapter";
import { PieceStatWorkbench, bindWorkbenchModal } from "./piece-stat-workbench";
import type { PiecePreviewServices } from "./piece-preview-renderer";
import { openSettingsModal } from "./settings-modal";
import { openRankingModal } from "./ranking-modal";
import { openFriendsModal } from "./friends-modal";
import { I18nManager } from "./i18n";
import { SocialService } from "./social-service";
import { appendGoogleSignIn } from './google-auth';
import { nicknameCopy, openNicknameDialog } from './nickname';
import {
  getOrCreateUserProfile,
  signInWithEmail,
  signUpWithEmail,
  signOutUser,
  type UserProfile,
} from "./supabase-auth";
import { getSupabaseClient } from "./supabase-client";
import { cancelItchAuth, startItchAuth } from "./itch-auth";
import { AdManager } from "./ad-manager";
import { escapeHtml } from "./html";
import { progressStorage } from "./progress-storage";
import { formatStageOneSurvivorsGoal, getStageOneSurvivorsBest } from "./solo-survivors";
import {
  PVE_MAX_STAGE,
  getInitialStage,
  safeRuntimeAssetUrl,
  renderHeaderActions,
  getRecommendation,
  renderProfilePanel,
  renderRecommendationCard,
  renderModeCards,
  renderFooterLinks,
  renderCommunityLink,
  lobbyState,
} from "./lobby";
import type { LobbyMode } from "./lobby";
import { MASTERY_DEFINITIONS, type MasteryId } from "./mastery";
import { masteryCopy, openMasteryBook } from "./mastery-ui";
import { questStorage } from "./quest-storage";
import { openQuestBook } from "./quest-ui";
import { weeklyChallengeCopy } from "./weekly-challenge-ui";
import { lobbyLayoutCopy } from "./lobby-layout-copy";
import { openHotseatMapMenu } from "./hotseat-map-menu";
import { DEFAULT_HOTSEAT_MAP_ID } from "./maps/map-catalog";
import { soloCopy } from "./crazygames-solo";
import { feedbackCopy } from "./feedback-copy";
import type { SoloRun } from "./solo-run";
import { soloRunText } from "./solo-run-copy";
import { openCosmeticShop } from "./shop";
import { uiText } from "./ui-text";

function openLogoutConfirm(runtime: MainMenuRuntime): void {
  if (runtime.overlay.querySelector(".lobby-logout-confirm")) return;

  const previousFocus = runtime.overlay.querySelector<HTMLButtonElement>("#menu-account-btn, #btn-logout");
  const dialog = document.createElement("section");
  dialog.className = "match-result-overlay menu-confirm-overlay lobby-logout-confirm";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "lobby-logout-confirm-title");
  dialog.innerHTML = `<div class="match-result-panel" style="max-width:380px; text-align:center; padding:24px;"><h1 id="lobby-logout-confirm-title">${escapeHtml(I18nManager.t("lobby.logout_confirm_title"))}</h1><div class="match-result-actions"><button type="button" data-logout-cancel>${escapeHtml(I18nManager.t("lobby.logout_confirm_no"))}</button><button type="button" data-logout-confirm>${escapeHtml(I18nManager.t("lobby.logout_confirm_yes"))}</button></div></div>`;

  const cancelButton = dialog.querySelector<HTMLButtonElement>("[data-logout-cancel]");
  const confirmButton = dialog.querySelector<HTMLButtonElement>("[data-logout-confirm]");
  if (!cancelButton || !confirmButton) return;

  const close = () => {
    dialog.remove();
    previousFocus?.focus();
  };
  cancelButton.addEventListener("click", close);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      event.preventDefault();
      (document.activeElement === cancelButton ? confirmButton : cancelButton).focus();
    }
    event.stopPropagation();
  });
  confirmButton.addEventListener("click", async () => {
    cancelButton.disabled = true;
    confirmButton.disabled = true;
    if (PLATFORM.id === "itch" && !await cancelItchAuth()) {
      cancelButton.disabled = false;
      confirmButton.disabled = false;
      return;
    }
    await progressStorage.flush();
    const sb = getSupabaseClient();
    if (sb) await signOutUser(sb);
    localStorage.removeItem("ca_logged_in_user");
    runtime.userProfile = null;
    lobbyState.profileExpanded = false;
    lobbyState.tutorialExpanded = false;
    dialog.remove();
    renderMainMenu(runtime);
  });

  runtime.overlay.append(dialog);
  cancelButton.focus();
}

export async function startLobbyMode(
  runtime: MainMenuRuntime,
  mode: LobbyMode,
  selectedStage = getInitialStage(runtime.metaRuntime.storage),
  tutorialType: "basic" | "advanced" = "basic",
  newSoloRun = false,
): Promise<void> {
  if (runtime.busy || !runtime.ready || !progressStorage.ready) return;
  if (PLATFORM.id === "crazygames" && mode !== "tutorial" && mode !== "stage" && mode !== "online") return;
  if (!PLATFORM.features.online && mode === "online") return;
  if (mode === "stage" && runtime.stageStartIssue) {
    if (!runtime.visible) await returnToMainMenu(runtime);
    // A fresh boot also reloads the progress the previous writer may have changed.
    const dialog = document.createElement("dialog");
    dialog.className = "match-result-panel";
    dialog.setAttribute("aria-labelledby", "stage-tab-message");
    dialog.innerHTML = `<p id="stage-tab-message">${escapeHtml(soloRunText(runtime.stageStartIssue))}</p>
      <form method="dialog" class="match-result-actions">
        <button value="close" autofocus>${escapeHtml(I18nManager.t("common.close"))}</button>
        <button value="retry">${escapeHtml(I18nManager.t("tier.retry"))}</button>
      </form>`;
    dialog.onclose = () => {
      dialog.remove();
      if (dialog.returnValue === "retry") window.location.reload();
    };
    document.body.append(dialog);
    dialog.showModal();
    return;
  }
  if (mode === "puzzle") {
    runtime.onOpenPuzzles?.();
    return;
  }
  runtime.busy = true;
  renderMainMenu(runtime);
  try {
    if (mode === "stage" && newSoloRun && runtime.onStartNewSoloRun) await runtime.onStartNewSoloRun(selectedStage);
    else if (mode === "tutorial") await runtime.onStartMode("tutorial", 1, tutorialType);
    else if (mode === "stage") await runtime.onStartMode("stage", selectedStage);
    else await runtime.onStartMode(mode);
    hideMainMenuAfterModeStart(runtime);
  } catch (error: unknown) {
    const status = runtime.overlay.querySelector<HTMLElement>("[data-menu-status]");
    runtime.busy = false;
    // The first-flick tutorial has already closed its UI before starting a stage.
    if (mode === "stage" && !runtime.visible) await returnToMainMenu(runtime);
    else renderMainMenu(runtime);
    if (error instanceof Error && error.name === "AbortError") return;
    console.error(error);
    const nextStatus = runtime.overlay.querySelector<HTMLElement>("[data-menu-status]");
    const message = mode === "stage"
      ? I18nManager.t("lobby.stage_start_failed")
      : I18nManager.t("lobby.match_start_failed");
    if (nextStatus) nextStatus.textContent = message;
    else if (status) status.textContent = message;
  }
}

export interface MainMenuRuntime {
  stageStartIssue?: "tabOccupied" | "saveFailed";
  getSoloRun?: () => SoloRun | null;
  onStartNewSoloRun?: (stage: number) => Promise<void>;
  onEndSoloRun?: () => Promise<void>;
  overlay: HTMLElement;
  returnButton: HTMLButtonElement;
  confirmOverlay: HTMLElement;
  pauseOverlay?: HTMLElement;
  metaRuntime: MetaRuntime;
  piecePreviewServices: PiecePreviewServices | null;
  closePveLobby?: () => void;
  closeHotseatMapSelection?: () => void;
  selectedHotseatMapId: string;
  ready: boolean;
  busy: boolean;
  visible: boolean;
  confirming: boolean;
  userProfile: UserProfile | null;
  shopLoginSku?: string;
  onStartMode: (mode: GameMode, selectedStage?: number, tutorialType?: "basic" | "advanced", mapId?: string) => Promise<void>;
  /** 퍼즐 목록을 여는 선택적 연결점입니다. 퍼즐 모듈이 없는 빌드에서는 버튼을 숨깁니다. */
  onOpenPuzzles?: () => void;
  onOpenWeeklyChallenge?: () => void;
  onOpenFirstFlick?: () => Promise<void>;
  onOpenPowerPractice?: () => Promise<void>;
  onReturnToMenu: () => Promise<void>;
  onConfirmAbandon: () => Promise<void>;
  canForfeitRound?: () => boolean;
  onForfeitRound?: () => Promise<void>;
  onResumeSoloConfirm?: (pausedMilliseconds: number) => void;
  verifiedPortalProfile?: UserProfile | null;
  temporaryPractice?: boolean;
  isStageMatch?: () => boolean;
  /** Main runtime supplies the active mode so the pause sheet stays local to offline play. */
  isLocalMatch?: () => boolean;
  getLocalMatchSummary?: () => string;
  getPendingStagePoints?: () => number;
  onStartFriendlyMatch?: (friend: any, roomId: string, isHost: boolean) => Promise<void> | void;
}

export function openHotseatMapSelection(runtime: MainMenuRuntime): void {
  if (PLATFORM.id === "crazygames") return;
  if (runtime.busy || !runtime.ready || !progressStorage.ready || runtime.closeHotseatMapSelection) return;
  runtime.closeHotseatMapSelection = openHotseatMapMenu(runtime.overlay, {
    selectedMapId: runtime.selectedHotseatMapId,
    onSelect: mapId => { runtime.selectedHotseatMapId = mapId; },
    onClose: () => { runtime.closeHotseatMapSelection = undefined; },
    onStart: async mapId => {
      if (runtime.busy || !runtime.ready || !progressStorage.ready) throw new Error("Hotseat world is not ready.");
      runtime.busy = true;
      renderMainMenu(runtime);
      try {
        await runtime.onStartMode("hotseat", undefined, undefined, mapId);
        hideMainMenuAfterModeStart(runtime);
      } finally {
        runtime.busy = false;
        if (runtime.visible) renderMainMenu(runtime);
      }
    },
  });
}

/**
 * PVE 로비 모달 (스테이지 선택 + 영구 강화 테크트리)을 연다.
 */
export function openPveLobbyModal(
  runtime: MainMenuRuntime,
  onStartStage: (stage: number) => Promise<void>,
  initialStage?: number,
): void {
  if (!progressStorage.ready) return;
  const modal = document.createElement("div");
  runtime.closePveLobby?.();
  modal.className = "pve-lobby-modal piece-stat-modal";
  modal.setAttribute("aria-label", I18nManager.t("lobby.stage_modal_title"));
  const card = document.createElement("div");
  card.className = "piece-stat-modal-card";
  const adapter = createPermanentResearchAdapter(runtime.metaRuntime);
  let workbench: PieceStatWorkbench | null = null;
  const motion = createPanelMotion();
  let selectedPiece: PieceType = "Pawn";
  const unsubscribeLang = I18nManager.subscribe(() => {
    if (modal.isConnected) renderContent();
  });
  const close = () => {
    unsubscribeLang();
    motion.cancel();
    workbench?.dispose(); workbench = null;
    modal.remove(); runtime.closePveLobby = undefined;
    renderMainMenu(runtime); unbindModal();
    runtime.overlay.querySelector<HTMLButtonElement>('[data-game-mode="stage"]')?.focus();
  };
  const unbindModal = bindWorkbenchModal(modal, close);
  runtime.closePveLobby = close;

  let activeTab: "stages" | "upgrades" = "stages";
  let selectedStage = Math.min(PVE_MAX_STAGE, Math.max(1, initialStage ?? 1));

  const renderContent = () => {
    if (workbench) selectedPiece = workbench.selection;
    workbench?.dispose(); workbench = null;
    card.dataset.activeTab = activeTab;
    modal.setAttribute("aria-label", I18nManager.t("lobby.stage_modal_title"));
    card.innerHTML = `
      <header class="pve-lobby-header">
        <h2>${I18nManager.t("lobby.stage_modal_title")}</h2>
        <div class="pve-lobby-header-actions">
          <span id="pve-points-held">${I18nManager.t("lobby.stage_points_held", { points: runtime.metaRuntime.state.points })}</span>
          <button type="button" id="pve-close-btn">${I18nManager.t("common.close")}</button>
        </div>
      </header>

      <div class="pve-lobby-tabs" role="tablist" aria-label="${I18nManager.t("lobby.stage_modal_title")}">
        <button type="button" id="tab-stages" role="tab" aria-selected="${activeTab === "stages"}" aria-controls="pve-tab-body">${I18nManager.t("lobby.stage_tab_stages")}</button>
        <button type="button" id="tab-upgrades" role="tab" aria-selected="${activeTab === "upgrades"}" aria-controls="pve-tab-body">${I18nManager.t("lobby.stage_tab_upgrades")}</button>
      </div>

      <div id="pve-tab-body" role="tabpanel" aria-labelledby="${activeTab === "stages" ? "tab-stages" : "tab-upgrades"}"></div>
    `;

    card.querySelector("#pve-close-btn")?.addEventListener("click", close);
    card.querySelector("#tab-stages")?.addEventListener("click", () => {
      activeTab = "stages";
      renderContent();
      card.querySelector<HTMLButtonElement>("#tab-stages")?.focus();
    });
    card.querySelector("#tab-upgrades")?.addEventListener("click", () => {
      activeTab = "upgrades";
      renderContent();
      card.querySelector<HTMLButtonElement>("#tab-upgrades")?.focus();
    });

    const body = card.querySelector("#pve-tab-body") as HTMLElement;

    if (activeTab === "stages") {
      const maxClearedStage = getMaxClearedStage(runtime.metaRuntime.storage);
      const unlockedMaxStage = Math.min(PVE_MAX_STAGE, maxClearedStage + 1);
      if (selectedStage > unlockedMaxStage) {
        selectedStage = unlockedMaxStage;
      }

      const stagePanel = document.createElement("section");
      stagePanel.className = "pve-stage-panel";
      const heading = document.createElement("header");
      heading.className = "pve-stage-heading";
      const survivorsGoal = PLATFORM.features.solo && selectedStage === 1
        ? formatStageOneSurvivorsGoal(getStageOneSurvivorsBest(progressStorage.owner)) : null;
      heading.innerHTML = `<h3>${I18nManager.t("lobby.stage_tab_stages")}</h3><p>${I18nManager.t("lobby.stage_desc", { stage: selectedStage, max: maxClearedStage })}</p>${survivorsGoal ? `<p class="pve-stage-survivors-goal">${escapeHtml(survivorsGoal)}</p>` : ""}`;
      stagePanel.append(heading);
      const grid = document.createElement("div");
      grid.className = "pve-stage-grid";
      for (let s = 1; s <= PVE_MAX_STAGE; s++) {
        const btn = document.createElement("button");
        const isCleared = s <= maxClearedStage;
        const isUnlocked = s <= unlockedMaxStage;
        const isSelected = selectedStage === s && isUnlocked;

        let statusText = isCleared ? I18nManager.t("lobby.stage_cleared") : s === unlockedMaxStage ? I18nManager.t("lobby.stage_challenge") : I18nManager.t("lobby.stage_locked");
        btn.type = "button";
        btn.className = "pve-stage-card";
        btn.dataset.stage = String(s);
        btn.dataset.cleared = String(isCleared);
        btn.setAttribute("aria-pressed", String(isSelected));
        btn.disabled = !isUnlocked;
        btn.innerHTML = `
          <strong>${I18nManager.t("lobby.stage_label", { stage: s })}</strong>
          <span>${statusText}</span>
        `;
        if (isUnlocked) {
          btn.onclick = () => {
            selectedStage = s;
            renderContent();
            card.querySelector<HTMLButtonElement>(`[data-stage="${s}"]`)?.focus();
          };
        }
        grid.appendChild(btn);
      }
      stagePanel.appendChild(grid);
      if (PLATFORM.features.solo && unlockedMaxStage < PVE_MAX_STAGE) {
        const lockHint = document.createElement("p");
        lockHint.className = "pve-stage-lock-hint";
        lockHint.textContent = soloRunText("lockedStageHint", { stage: unlockedMaxStage });
        heading.appendChild(lockHint);
      }

      const startBox = document.createElement("div");
      startBox.className = "pve-stage-footer";
      startBox.innerHTML = `
        <button type="button" id="pve-start-btn">
          ${I18nManager.t("lobby.stage_start_btn", { stage: selectedStage })}
        </button>
      `;
      stagePanel.appendChild(startBox);
      body.appendChild(stagePanel);

      startBox.querySelector("#pve-start-btn")?.addEventListener("click", async () => {
        close();
        if (PLATFORM.features.solo && runtime.onStartNewSoloRun) await startLobbyMode(runtime, "stage", selectedStage, "basic", true);
        else await onStartStage(selectedStage);
      });
    } else {
      workbench = new PieceStatWorkbench(adapter, {
        selectedPiece,
        previewServices: runtime.piecePreviewServices,
        onSummaryChange: () => {
          const points = card.querySelector("#pve-points-held");
          if (points) points.textContent = I18nManager.t("lobby.stage_points_held", { points: runtime.metaRuntime.state.points });
        },
      });
      body.append(workbench.element);
    }
    motion.refresh(card, activeTab, body);
  };

  modal.appendChild(card);
  runtime.overlay.appendChild(modal);
  renderContent();
}

/**
 * 게임 월드 준비 여부를 반영해 모드 시작 버튼을 갱신한다.
 */
export function setMainMenuReady(
  runtime: MainMenuRuntime,
  ready: boolean,
): void {
  runtime.ready = ready;
  if (PLATFORM.id === "poki" || PLATFORM.features.solo) runtime.overlay.inert = !ready;
  renderMainMenu(runtime);
}

/**
 * 인게임 UI를 가리고 영구 메타가 보존된 메인 메뉴를 표시한다.
 */
export function showMainMenu(runtime: MainMenuRuntime): void {
  gameplay.leave("main-menu");
  runtime.closeHotseatMapSelection?.();
  runtime.busy = false;
  runtime.ready = true;
  runtime.visible = true;
  runtime.confirming = false;
  if (runtime.pauseOverlay) runtime.pauseOverlay.hidden = true;
  runtime.overlay.hidden = false;
  runtime.confirmOverlay.hidden = true;
  runtime.returnButton.hidden = true;
  renderMainMenu(runtime);
  if (!PLATFORM.features.solo) void AdManager.showBanner();
  runtime.overlay
    .querySelector<HTMLButtonElement>(".lobby-modes [data-game-mode], [data-game-mode], #auth-tab-guest")
    ?.focus();
}

/**
 * 모드 보드와 상대 준비가 모두 끝난 뒤 메뉴를 닫고 인게임 메뉴 버튼을 연다.
 */
export function hideMainMenuAfterModeStart(
  runtime: MainMenuRuntime,
): void {
  runtime.closePveLobby?.();
  runtime.closeHotseatMapSelection?.();
  runtime.busy = false;
  runtime.visible = false;
  runtime.overlay.hidden = true;
  runtime.returnButton.hidden = false;
}

/**
 * 메뉴와 포기 확인 중에는 키보드·포인터 게임 입력을 모두 막아야 함을 반환한다.
 */
export function isMenuBlocking(runtime: MainMenuRuntime): boolean {
  return runtime.visible || runtime.confirming || runtime.busy;
}

/**
 * 포기 확인 없이 이미 끝난 대국에서 런 정리 후 메뉴로 돌아간다.
 */
export async function returnToMainMenu(
  runtime: MainMenuRuntime,
  afterCompletedMatch = false,
): Promise<void> {
  gameplay.leave("return-to-menu");
  runtime.busy = true;
  try {
    if (afterCompletedMatch && !PLATFORM.features.solo) {
      try { await AdManager.showInterstitial(); }
      catch (error) { console.warn("전면 광고를 표시하지 못했습니다.", error); }
    }
    await runtime.onReturnToMenu();
  } finally {
    runtime.busy = false;
    runtime.ready = true;
    showMainMenu(runtime);
  }
}
/**
 * 메인 메뉴 화면을 갱신한다. (로그인 전: 게스트/로그인/가입 폼 / 로그인 후: 유저 프로필 + 게임 모드 선택)
 */
export function renderMainMenu(runtime: MainMenuRuntime, returnToShop?: string): void {
  const panel = runtime.overlay.querySelector<HTMLElement>(".main-menu-panel");
  if (panel === null) return;
  const oldDialog = panel.querySelector<HTMLDialogElement>(".lobby-fit-dialog[open]");
  const previousSheet = oldDialog?.dataset.lobbySheet;
  if (oldDialog) {
    oldDialog.dataset.restoreFocus = "false";
    oldDialog.close();
  }

  if ((!PLATFORM.features.accounts || PLATFORM.id === "itch") && localStorage.getItem("ca_logged_in_user") !== "true") {
    localStorage.setItem("ca_local_nickname", PLATFORM.features.solo ? "Player" : `Player_${Math.floor(1000 + Math.random() * 9000)}`);
    localStorage.setItem("ca_logged_in_user", "true");
  }

  if (runtime.verifiedPortalProfile && runtime.verifiedPortalProfile.id === progressStorage.owner) {
    runtime.userProfile = runtime.verifiedPortalProfile;
  } else if (localStorage.getItem("ca_logged_in_user") === "true") {
    const classicMmr = Number(localStorage.getItem("ca_local_classic_mmr") || localStorage.getItem("ca_local_mmr") || 1200);
    const strategyMmr = Number(localStorage.getItem("ca_local_strategy_mmr") || localStorage.getItem("ca_local_mmr") || 1200);
    const classicWins = Number(localStorage.getItem("ca_local_classic_wins") || 0);
    const classicDraws = Number(localStorage.getItem("ca_local_classic_draws") || 0);
    const classicLosses = Number(localStorage.getItem("ca_local_classic_losses") || 0);
    const strategyWins = Number(localStorage.getItem("ca_local_strategy_wins") || 0);
    const strategyDraws = Number(localStorage.getItem("ca_local_strategy_draws") || 0);
    const strategyLosses = Number(localStorage.getItem("ca_local_strategy_losses") || 0);

    runtime.userProfile = {
      id: runtime.userProfile?.id || localStorage.getItem("ca_guest_user_uuid") || "local_guest",
      nickname: localStorage.getItem("ca_local_nickname") || runtime.userProfile?.nickname || "알까기플레이어",
      mmr: classicMmr,
      classicMmr,
      strategyMmr,
      wins: classicWins + strategyWins,
      losses: classicLosses + strategyLosses,
      draws: classicDraws + strategyDraws,
      classicWins,
      classicDraws,
      classicLosses,
      strategyWins,
      strategyDraws,
      strategyLosses,
    };
  }

  const user = runtime.userProfile as UserProfile;
  const shopLogin = runtime.shopLoginSku;
  panel.classList.toggle("lobby-fit", progressStorage.ready && runtime.ready && user !== null && !shopLogin);
  const isCrazyGames = PLATFORM.id === "crazygames";
  if (isCrazyGames) panel.dataset.portal = "crazygames";
  else delete panel.dataset.portal;

  if (!progressStorage.ready) {
    panel.innerHTML = `<h1 id="main-menu-title">${escapeHtml(I18nManager.t("lobby.progress_title"))}</h1><p role="status">${escapeHtml(progressStorage.status)}</p>${progressStorage.conflict && !PLATFORM.features.solo ? '' : `<button type="button" id="progress-retry">${escapeHtml(I18nManager.t("lobby.progress_retry"))}</button>`}${progressStorage.conflict ? `<button type="button" id="progress-use-server">${escapeHtml(I18nManager.t("lobby.progress_use_server"))}</button>` : ''}${PLATFORM.features.solo ? '' : `<button type="button" id="progress-signout">${escapeHtml(I18nManager.t("common.logout"))}</button>`}`;
    panel.querySelector("#progress-retry")?.addEventListener("click", () => {
      if (PLATFORM.features.solo) window.location.reload();
      else void progressStorage.retry();
    });
    panel.querySelector("#progress-use-server")?.addEventListener("click", async () => { await progressStorage.useServer(); if (progressStorage.ready) window.location.reload(); });
    panel.querySelector("#progress-signout")?.addEventListener("click", async () => {
      const client = getSupabaseClient();
      if (client) await signOutUser(client);
      localStorage.removeItem("ca_logged_in_user");
      window.location.reload();
    });
    return;
  }

  if (PLATFORM.features.accounts && PLATFORM.id !== "itch" && (user === null || shopLogin)) {
    // -------------------------------------------------------------
    // 1. 미로그인 상태: 로그인 / 회원가입 / 게스트 로그인 뷰
    // -------------------------------------------------------------
    panel.innerHTML = `
      <header class="lobby-header"><h1 id="main-menu-title">${I18nManager.t("lobby.title")}</h1>${renderHeaderActions()}</header>
      <div style="display:flex; gap:6px; background:#0f172a; padding:4px; border-radius:8px; margin-bottom:16px;">
        <button id="auth-tab-guest" style="flex:1; border:none; border-radius:6px; padding:8px 4px; font-size:12px; font-weight:700; cursor:pointer; background:#2563eb; color:white;">${I18nManager.t("lobby.guest_tab")}</button>
        <button id="auth-tab-login" style="flex:1; border:none; border-radius:6px; padding:8px 4px; font-size:12px; font-weight:700; cursor:pointer; background:transparent; color:#94a3b8;">${I18nManager.t("lobby.login_tab")}</button>
        <button id="auth-tab-signup" style="flex:1; border:none; border-radius:6px; padding:8px 4px; font-size:12px; font-weight:700; cursor:pointer; background:transparent; color:#94a3b8;">${I18nManager.t("lobby.signup_tab")}</button>
      </div>

      <div id="auth-tab-content"></div>
      <nav class="site-menu-links" aria-label="${escapeHtml(I18nManager.t("lobby.footer_guide"))}"><a href="./about.html">${escapeHtml(I18nManager.t("lobby.nav_about"))}</a><a href="./guide.html">${escapeHtml(I18nManager.t("lobby.nav_guide"))}</a><a href="./tiers.html">${escapeHtml(I18nManager.t("lobby.nav_tiers"))}</a><a href="./updates.html">${escapeHtml(I18nManager.t("lobby.footer_updates"))}</a><a href="./privacy.html">${escapeHtml(I18nManager.t("lobby.footer_privacy"))}</a></nav>${renderCommunityLink()}
      <p class="main-menu-status" data-menu-status aria-live="polite" style="margin-top:12px; font-size:13px; min-height:16px; color:#ef4444;"></p>
    `;

    panel.querySelector("#menu-ranking-btn")?.addEventListener("click", () => {
      if (PLATFORM.features.online) void openRankingModal(runtime.overlay, runtime.userProfile);
    });

    panel.querySelector("#menu-friends-btn")?.addEventListener("click", () => {
      if (PLATFORM.features.online) void openFriendsModal(runtime.overlay, runtime.userProfile, {
        onStartFriendlyMatch: (friend, roomId, isHost) => {
          void runtime.onStartFriendlyMatch?.(friend, roomId, isHost);
        },
      });
    });

    panel.querySelector("#menu-sound-btn")?.addEventListener("click", () => {
      openSettingsModal(runtime.overlay, () => runtime.userProfile);
    });

    let currentAuthTab: "guest" | "login" | "signup" = shopLogin ? "login" : "guest";
    const guestTab = panel.querySelector<HTMLButtonElement>("#auth-tab-guest")!;
    if (shopLogin) guestTab.textContent = "← " + lobbyLayoutCopy().shop;

    const renderAuthTab = () => {
      const content = panel.querySelector("#auth-tab-content") as HTMLElement;
      if (!content) return;

      const tabGuest = panel.querySelector("#auth-tab-guest") as HTMLElement;
      const tabLogin = panel.querySelector("#auth-tab-login") as HTMLElement;
      const tabSignup = panel.querySelector("#auth-tab-signup") as HTMLElement;

      tabGuest.style.background = currentAuthTab === "guest" ? "#2563eb" : "transparent";
      tabGuest.style.color = currentAuthTab === "guest" ? "white" : "#94a3b8";

      tabLogin.style.background = currentAuthTab === "login" ? "#2563eb" : "transparent";
      tabLogin.style.color = currentAuthTab === "login" ? "white" : "#94a3b8";

      tabSignup.style.background = currentAuthTab === "signup" ? "#2563eb" : "transparent";
      tabSignup.style.color = currentAuthTab === "signup" ? "white" : "#94a3b8";

      const status = panel.querySelector<HTMLElement>("[data-menu-status]");
      if (status) status.textContent = "";

      if (currentAuthTab === "guest") {
        const savedNick = localStorage.getItem("ca_local_nickname") || `Player_${Math.floor(1000 + Math.random() * 9000)}`;
        content.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <div>
              <label style="display:block; font-size:12px; color:#94a3b8; margin-bottom:4px; font-weight:600;">${I18nManager.t("lobby.nickname_label")}</label>
              <input type="text" id="guest-nickname-input" value="${escapeHtml(savedNick)}" style="width:100%; box-sizing:border-box; background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px; color:#f8fafc; font-size:14px;" />
            </div>
            <button id="btn-guest-submit" style="background:#2563eb; color:white; border:none; border-radius:8px; padding:12px; font-size:14px; font-weight:700; cursor:pointer; margin-top:4px;">
              ${I18nManager.t("lobby.guest_btn")}
            </button>
          </div>
        `;
        content.querySelector("#btn-guest-submit")?.addEventListener("click", async () => {
          const nickInput = content.querySelector("#guest-nickname-input") as HTMLInputElement;
          const nick = nickInput?.value.trim() || savedNick;
          localStorage.setItem("ca_local_nickname", nick);
          localStorage.setItem("ca_logged_in_user", "true");

          const sb = getSupabaseClient();
          if (sb) {
            const prof = await getOrCreateUserProfile(sb);
            prof.nickname = nick;
            runtime.userProfile = prof;
          } else {
            const classicMmr = Number(localStorage.getItem("ca_local_classic_mmr") || localStorage.getItem("ca_local_mmr") || 1200);
            const strategyMmr = Number(localStorage.getItem("ca_local_strategy_mmr") || localStorage.getItem("ca_local_mmr") || 1200);
            const classicWins = Number(localStorage.getItem("ca_local_classic_wins") || 0);
            const classicDraws = Number(localStorage.getItem("ca_local_classic_draws") || 0);
            const classicLosses = Number(localStorage.getItem("ca_local_classic_losses") || 0);
            const strategyWins = Number(localStorage.getItem("ca_local_strategy_wins") || 0);
            const strategyDraws = Number(localStorage.getItem("ca_local_strategy_draws") || 0);
            const strategyLosses = Number(localStorage.getItem("ca_local_strategy_losses") || 0);
            runtime.userProfile = {
              id: "local_guest",
              nickname: nick,
              mmr: classicMmr,
              classicMmr,
              strategyMmr,
              wins: classicWins + strategyWins,
              losses: classicLosses + strategyLosses,
              draws: classicDraws + strategyDraws,
              classicWins,
              classicDraws,
              classicLosses,
              strategyWins,
              strategyDraws,
              strategyLosses,
            };
          }
          renderMainMenu(runtime);
        });
      } else if (currentAuthTab === "login") {
        content.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <div>
              <label style="display:block; font-size:12px; color:#94a3b8; margin-bottom:4px; font-weight:600;">${I18nManager.t("lobby.email_label")}</label>
              <input type="email" id="login-email-input" placeholder="user@example.com" style="width:100%; box-sizing:border-box; background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px; color:#f8fafc; font-size:14px;" />
            </div>
            <div>
              <label style="display:block; font-size:12px; color:#94a3b8; margin-bottom:4px; font-weight:600;">${I18nManager.t("lobby.pw_label")}</label>
              <input type="password" id="login-pw-input" placeholder="••••••••" style="width:100%; box-sizing:border-box; background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px; color:#f8fafc; font-size:14px;" />
            </div>
            <button id="btn-login-submit" style="background:#2563eb; color:white; border:none; border-radius:8px; padding:12px; font-size:14px; font-weight:700; cursor:pointer; margin-top:4px;">
              ${I18nManager.t("lobby.login_btn")}
            </button>
          </div>
        `;
        content.querySelector("#btn-login-submit")?.addEventListener("click", async () => {
          const email = (content.querySelector("#login-email-input") as HTMLInputElement)?.value;
          const pw = (content.querySelector("#login-pw-input") as HTMLInputElement)?.value;
          const sb = getSupabaseClient();
          if (!sb) {
            if (status) status.textContent = I18nManager.t("lobby.supabase_not_configured");
            return;
          }
          const res = await signInWithEmail(sb, email, pw);
          if (res.success && res.user) {
            localStorage.setItem("ca_logged_in_user", "true");
            runtime.userProfile = res.user;
            SocialService.init(res.user);
            renderMainMenu(runtime);
          } else {
            if (status) status.textContent = res.error || I18nManager.t("lobby.login_failed");
          }
        });
      } else {
        content.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <div>
              <label style="display:block; font-size:12px; color:#94a3b8; margin-bottom:4px; font-weight:600;">${I18nManager.t("lobby.email_label")}</label>
              <input type="email" id="signup-email-input" placeholder="user@example.com" style="width:100%; box-sizing:border-box; background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px; color:#f8fafc; font-size:14px;" />
            </div>
            <div>
              <label style="display:block; font-size:12px; color:#94a3b8; margin-bottom:4px; font-weight:600;">${I18nManager.t("lobby.pw_signup_label")}</label>
              <input type="password" id="signup-pw-input" placeholder="••••••••" style="width:100%; box-sizing:border-box; background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px; color:#f8fafc; font-size:14px;" />
            </div>
            <div>
              <label style="display:block; font-size:12px; color:#94a3b8; margin-bottom:4px; font-weight:600;">${I18nManager.t("lobby.nickname_label")}</label>
              <input type="text" id="signup-nick-input" placeholder="${escapeHtml(I18nManager.t("lobby.nickname_placeholder"))}" style="width:100%; box-sizing:border-box; background:#0f172a; border:1px solid #334155; border-radius:8px; padding:10px; color:#f8fafc; font-size:14px;" />
            </div>
            <button id="btn-signup-submit" style="background:#16a34a; color:white; border:none; border-radius:8px; padding:12px; font-size:14px; font-weight:700; cursor:pointer; margin-top:4px;">
              ${I18nManager.t("lobby.signup_btn")}
            </button>
          </div>
        `;
        content.querySelector("#btn-signup-submit")?.addEventListener("click", async () => {
          const email = (content.querySelector("#signup-email-input") as HTMLInputElement)?.value;
          const pw = (content.querySelector("#signup-pw-input") as HTMLInputElement)?.value;
          const nick = (content.querySelector("#signup-nick-input") as HTMLInputElement)?.value;
          const sb = getSupabaseClient();
          if (!sb) {
            if (status) status.textContent = I18nManager.t("lobby.supabase_not_configured");
            return;
          }
          const res = await signUpWithEmail(sb, email, pw, nick);
          if (res.success && res.user) {
            localStorage.setItem("ca_logged_in_user", "true");
            runtime.userProfile = res.user;
            SocialService.init(res.user);
            renderMainMenu(runtime);
          } else {
            if (status) status.textContent = res.error || I18nManager.t("lobby.signup_failed");
          }
        });
      }
      appendGoogleSignIn(content);
    };

    guestTab.addEventListener("click", () => {
      if (shopLogin) {
        runtime.shopLoginSku = undefined;
        renderMainMenu(runtime, shopLogin);
        return;
      }
      currentAuthTab = "guest";
      renderAuthTab();
    });
    panel.querySelector("#auth-tab-login")?.addEventListener("click", () => {
      currentAuthTab = "login";
      renderAuthTab();
    });
    panel.querySelector("#auth-tab-signup")?.addEventListener("click", () => {
      currentAuthTab = "signup";
      renderAuthTab();
    });

    renderAuthTab();
    if (shopLogin) panel.querySelector<HTMLElement>("#login-email-input")?.focus();
    return;
  }

  // -------------------------------------------------------------
  // 2. 로그인 완료 상태: 유저 정보 + 게임 모드 선택 뷰
  // -------------------------------------------------------------
  const maxClearedStage = getMaxClearedStage(runtime.metaRuntime.storage);
  const recommendation = getRecommendation(runtime);
  const heroAsset = safeRuntimeAssetUrl(recommendation.assetId);
  const layoutCopy = lobbyLayoutCopy();
  const settings = escapeHtml(I18nManager.t("common.settings"));
  const accountTitle = escapeHtml(I18nManager.t("lobby.profile_sheet_title"));
  const tutorialTitle = escapeHtml(I18nManager.t("lobby.tutorial_sheet_title"));
  const tutorialLabel = escapeHtml(I18nManager.t("lobby.footer_tutorial"));
  const privacyLabel = escapeHtml(I18nManager.t("lobby.footer_privacy"));
  const moreLabel = escapeHtml(layoutCopy.more);
  const closeLabel = escapeHtml(I18nManager.t("common.close"));
  const sheet = (name: string, title: string, body: string) => `<dialog id="lobby-${name}-dialog" class="lobby-fit-dialog" data-lobby-sheet="${name}" aria-label="${title}"><header class="lobby-fit-dialog-header"><h2>${title}</h2><button type="button" data-lobby-sheet-close aria-label="${closeLabel}">${closeLabel}</button></header><div class="lobby-fit-dialog-body">${body}</div></dialog>`;
  const itchAccountBody = progressStorage.owner
    ? `<p>Signed in as ${escapeHtml(user.nickname)}. Account progress syncs across devices. Stage run upgrades and checkpoints stay in this browser.</p><p>Link your itch.io identity to this account for future itch.io sign-in. Linking does not merge accounts or transfer progress. If this itch.io identity already belongs to another account, linking will fail.</p><button type="button" id="itch-auth-link">Link itch.io to this account</button><button type="button" id="itch-auth-cancel" hidden>Cancel itch.io sign-in</button><p role="status" data-itch-oauth-status aria-live="polite"></p><button type="button" id="btn-logout">${escapeHtml(I18nManager.t("common.logout"))}</button>`
    : `<p>Sign in with itch.io to sync account progress. Your guest stage run upgrades and checkpoints stay in this browser and are not moved to the signed-in account.</p><button type="button" id="itch-auth-sign-in">Sign in with itch.io</button><button type="button" id="itch-auth-cancel" hidden>Cancel itch.io sign-in</button><p role="status" data-itch-oauth-status aria-live="polite"></p><p>Sign in with an existing email account to sync account progress. Guest play stays available. Stage run upgrades and checkpoints stay in this browser. Google sign-in is unavailable here.</p><form id="itch-account-login"><label>Email <input name="email" type="email" autocomplete="email" required></label><label>Password <input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Sign in</button><p role="status" data-itch-auth-status aria-live="polite"></p></form>`;
  const accountBody = PLATFORM.id === "itch" ? itchAccountBody : isCrazyGames ? "" : `<div class="lobby-profile is-expanded" data-expanded="true">${renderProfilePanel(user, runtime.metaRuntime.state.points, true)}</div><button type="button" data-open-mastery>${escapeHtml(masteryCopy().book)}</button>${PLATFORM.features.online ? `<button type="button" id="menu-ranking-btn">${escapeHtml(I18nManager.t("common.ranking_btn"))}</button><button type="button" id="menu-friends-btn">${escapeHtml(I18nManager.t("common.friends_btn"))}</button>` : ""}${PLATFORM.features.accounts ? `<button type="button" id="btn-logout">${escapeHtml(I18nManager.t("common.logout"))}</button>` : ""}`;
  const tutorialBody = `${runtime.onOpenFirstFlick ? `<button type="button" class="lobby-tutorial-choice" data-first-flick>${escapeHtml(soloCopy().quick)}</button>` : ""}<button type="button" class="lobby-tutorial-choice" data-game-mode="tutorial" data-tutorial-type="basic">${escapeHtml(I18nManager.t("lobby.tutorial_basic"))}</button><button type="button" class="lobby-tutorial-choice" data-game-mode="tutorial" data-tutorial-type="advanced">${escapeHtml(I18nManager.t("lobby.tutorial_advanced"))}</button>${runtime.onOpenPowerPractice ? `<button type="button" class="lobby-tutorial-choice" data-power-practice>${escapeHtml(feedbackCopy().practice)}</button>` : ""}`;
  const tutorialTrigger = `<button type="button" id="menu-tutorial-btn"${isCrazyGames ? ' class="lobby-fit-tutorial"' : ""} aria-haspopup="dialog" aria-controls="lobby-tutorial-dialog">${isCrazyGames ? renderHeaderActions("tutorial", 22) : ""}${tutorialLabel}${isCrazyGames ? renderHeaderActions("chevron", 22) : ""}</button>`;
  const nav = isCrazyGames ? "" : `<nav class="lobby-fit-nav" aria-label="${escapeHtml(I18nManager.t("lobby.other_modes"))}"><button type="button" data-open-quests${questStorage.view().ready ? "" : " disabled"}><span aria-hidden="true">☷</span>${escapeHtml(layoutCopy.quests)}</button><button type="button" data-open-weekly-challenge>${renderHeaderActions("trophy", 18)}${escapeHtml(weeklyChallengeCopy().title)}</button>${tutorialTrigger}<button type="button" id="menu-more-btn" aria-haspopup="dialog" aria-controls="lobby-more-dialog">${moreLabel}</button></nav>`;
  const accountButton = `<button type="button" id="menu-account-btn" aria-haspopup="dialog" aria-controls="lobby-account-dialog" aria-label="${accountTitle}"><img src="${escapeHtml(safeRuntimeAssetUrl("lobbyAvatar"))}" alt=""><span class="lobby-header-identity"><strong>${escapeHtml(user.nickname)}</strong><small>${escapeHtml(layoutCopy.account)}</small></span></button>`;
  const headerActions = isCrazyGames
    ? `<button type="button" id="menu-privacy-btn" aria-haspopup="dialog" aria-controls="lobby-privacy-dialog">${privacyLabel}</button>`
    : `${accountButton}${PLATFORM.features.accounts ? `<button type="button" id="menu-shop-btn">${escapeHtml(layoutCopy.shop)}</button>` : ""}`;
  panel.innerHTML = `<header class="lobby-header"><h1 id="main-menu-title"><span class="lobby-brand-icon" aria-hidden="true">♞</span>${escapeHtml(I18nManager.t("lobby.title"))}</h1><div class="lobby-fit-header-actions">${headerActions}<button type="button" id="menu-sound-btn" aria-label="${settings}" title="${settings}">${renderHeaderActions("gear", 20)}</button></div></header><div data-progress-controls ${progressStorage.saveFailed || progressStorage.masteryPending || progressStorage.bannersPending ? "" : "hidden"}><p data-progress-status role="status">${escapeHtml(progressStorage.status)}</p><button type="button" id="progress-save">${escapeHtml(I18nManager.t("lobby.progress_retry_save"))}</button></div><div class="lobby-fit-body">${renderRecommendationCard(recommendation, heroAsset)}<div class="lobby-fit-mode-area">${renderModeCards(runtime, maxClearedStage)}${isCrazyGames ? tutorialTrigger : ""}</div></div>${nav}<p class="main-menu-status" data-menu-status aria-live="polite"></p>${isCrazyGames ? sheet("privacy", privacyLabel, renderFooterLinks()) : sheet("account", accountTitle, accountBody)}${sheet("tutorial", tutorialTitle, tutorialBody)}${isCrazyGames ? "" : sheet("more", moreLabel, renderFooterLinks())}`;
  const openSheet = (name: string): void => {
    const dialog = panel.querySelector<HTMLDialogElement>(`.lobby-fit-dialog[data-lobby-sheet="${name}"]`);
    if (dialog && !dialog.open) {
      delete dialog.dataset.restoreFocus;
      dialog.showModal();
    }
  };
  const closeSheet = (restoreFocus = true): void => {
    const dialog = panel.querySelector<HTMLDialogElement>(".lobby-fit-dialog[open]");
    if (dialog) {
      dialog.dataset.restoreFocus = String(restoreFocus);
      dialog.close();
    }
  };
  panel.querySelector<HTMLButtonElement>("[data-first-flick]")?.addEventListener("click", () => {
    if (runtime.busy || !runtime.ready) return;
    closeSheet(false);
    void runtime.onOpenFirstFlick?.();
  });
  panel.querySelector<HTMLButtonElement>("[data-power-practice]")?.addEventListener("click", () => {
    if (runtime.busy || !runtime.ready) return;
    closeSheet(false);
    void runtime.onOpenPowerPractice?.();
  });
  let itchShopSelection: string | undefined;
  for (const dialog of panel.querySelectorAll<HTMLDialogElement>(".lobby-fit-dialog")) {
    dialog.querySelector("[data-lobby-sheet-close]")?.addEventListener("click", async () => {
      if (PLATFORM.id === "itch" && dialog.dataset.lobbySheet === "account" && !await cancelItchAuth()) return;
      closeSheet();
    });
    dialog.addEventListener("close", async () => {
      if (PLATFORM.id === "itch" && dialog.dataset.lobbySheet === "account" && !await cancelItchAuth()) {
        if (dialog.isConnected && !dialog.open) dialog.showModal();
        return;
      }
      if (!dialog.isConnected || dialog.dataset.restoreFocus === "false") return;
      if (dialog.dataset.lobbySheet === "account" && itchShopSelection) {
        renderMainMenu(runtime, itchShopSelection);
        return;
      }
      const opener = dialog.dataset.lobbySheet === "account" ? "#menu-account-btn" : dialog.dataset.lobbySheet === "tutorial" ? "#menu-tutorial-btn" : dialog.dataset.lobbySheet === "privacy" ? "#menu-privacy-btn" : "#menu-more-btn";
      panel.querySelector<HTMLButtonElement>(opener)?.focus();
    });
  }
  panel.querySelector("#menu-account-btn")?.addEventListener("click", () => openSheet("account"));
  const shopButton = panel.querySelector<HTMLButtonElement>("#menu-shop-btn");
  if (shopButton) {
    const openShop = (sku?: string) => {
      if (runtime.busy || !runtime.ready) return;
      shopButton.focus({ preventScroll: true });
      openCosmeticShop(runtime.overlay, user.nickname, selected => {
        // Signing in reloads the app. Only carry the preview choice across that reload.
        try { sessionStorage.setItem("ca_shop_return", selected); } catch { /* Storage may be disabled. */ }
        if (PLATFORM.id === "itch") {
          itchShopSelection = selected;
          openSheet("account");
          return;
        }
        runtime.shopLoginSku = selected;
        renderMainMenu(runtime);
      }, sku);
    };
    shopButton.addEventListener("click", () => openShop());
    if (runtime.ready && runtime.visible && !runtime.busy) {
      let sku = returnToShop;
      try {
        sku ??= sessionStorage.getItem("ca_shop_return") ?? undefined;
        if (sku) sessionStorage.removeItem("ca_shop_return");
      } catch { /* Cancel still restores the in-memory selection. */ }
      if (sku) openShop(sku);
    }
  }
  const itchStatus = panel.querySelector<HTMLElement>('[data-itch-oauth-status]');
  const itchCancel = panel.querySelector<HTMLButtonElement>('#itch-auth-cancel');
  const itchButton = panel.querySelector<HTMLButtonElement>('#itch-auth-sign-in, #itch-auth-link');
  itchButton?.addEventListener('click', () => {
    if (PLATFORM.id !== "itch") return;
    const client = getSupabaseClient();
    if (!client) { if (itchStatus) itchStatus.textContent = I18nManager.t('lobby.supabase_not_configured'); return; }
    startItchAuth(client, Boolean(progressStorage.owner), (message, busy) => {
      if (itchStatus?.isConnected) itchStatus.textContent = message;
      if (itchCancel?.isConnected) itchCancel.hidden = !busy;
    });
  });
  itchCancel?.addEventListener('click', async () => {
    if (PLATFORM.id !== "itch") return;
    const cancelled = await cancelItchAuth();
    if (!cancelled) return;
    if (itchStatus?.isConnected) itchStatus.textContent = 'Itch.io sign-in cancelled.';
    itchCancel.hidden = true;
  });
  panel.querySelector<HTMLFormElement>("#itch-account-login")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (PLATFORM.id !== "itch") return;
    const form = event.currentTarget as HTMLFormElement;
    if (!await cancelItchAuth()) return;
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const status = form.querySelector<HTMLElement>("[data-itch-auth-status]");
    const email = form.querySelector<HTMLInputElement>('input[name="email"]')?.value ?? "";
    const password = form.querySelector<HTMLInputElement>('input[name="password"]')?.value ?? "";
    const client = getSupabaseClient();
    if (!client) { if (status) status.textContent = I18nManager.t("lobby.supabase_not_configured"); return; }
    if (button) button.disabled = true;
    if (status) status.textContent = "Signing in...";
    try {
      const result = await signInWithEmail(client, email, password);
      if (!result.success) { if (status) status.textContent = result.error || I18nManager.t("lobby.login_failed"); return; }
      // The auth listener reloads into the account's isolated progress namespace.
      window.location.reload();
    } catch { if (status) status.textContent = I18nManager.t("lobby.login_failed"); }
    finally { if (button) button.disabled = false; }
  });
  panel.querySelector("#menu-privacy-btn")?.addEventListener("click", () => openSheet("privacy"));
  panel.querySelector("#menu-tutorial-btn")?.addEventListener("click", () => openSheet("tutorial"));
  panel.querySelector("#menu-more-btn")?.addEventListener("click", () => openSheet("more"));
  if (previousSheet) openSheet(previousSheet);
  panel.querySelector("#progress-save")?.addEventListener("click", () => { void progressStorage.retry(); });
  markMenuPressables(panel);
  if (PLATFORM.features.accounts && progressStorage.owner === user.id) {
    const editName = document.createElement('button');
    editName.type = 'button';
    editName.dataset.editNickname = '';
    editName.textContent = nicknameCopy()[0];
    editName.style.cssText = 'min-height:44px;padding:8px 12px;font:inherit;white-space:normal;';
    editName.onclick = () => {
      const client = getSupabaseClient();
      if (client) {
        closeSheet(false);
        openNicknameDialog(client, user, name => {
          if (runtime.userProfile?.id === user.id) {
            runtime.userProfile.nickname = name;
            SocialService.init(runtime.userProfile);
            renderMainMenu(runtime);
          }
        });
      }
    };
    panel.querySelector('#menu-profile-panel')?.append(editName);
  }
  panel.querySelector("#menu-ranking-btn")?.addEventListener("click", () => {
    closeSheet(false);
    if (PLATFORM.features.online) void openRankingModal(runtime.overlay, runtime.userProfile);
  });

  panel.querySelector("#menu-friends-btn")?.addEventListener("click", () => {
    closeSheet(false);
    if (PLATFORM.features.online) void openFriendsModal(runtime.overlay, runtime.userProfile, {
      onStartFriendlyMatch: (friend, roomId, isHost) => {
        void runtime.onStartFriendlyMatch?.(friend, roomId, isHost);
      },
    });
  });

  panel.querySelector("#menu-sound-btn")?.addEventListener("click", () => {
    openSettingsModal(runtime.overlay, () => runtime.userProfile);
  });

  panel.querySelector("[data-open-mastery]")?.addEventListener("click", () => {
    closeSheet(false);
    openMasteryBook(runtime.overlay, progressStorage, (id: MasteryId) => {
      const route = MASTERY_DEFINITIONS.find(definition => definition.id === id)?.route;
      if (route === "puzzle") void startLobbyMode(runtime, "puzzle");
      else if (route === "tutorial") void startLobbyMode(runtime, "tutorial", 1, "basic");
      else openPveLobbyModal(runtime, stage => startLobbyMode(runtime, "stage", stage));
    }, () => renderMainMenu(runtime));
  });
  panel.querySelectorAll("[data-open-quests]").forEach(button => button.addEventListener("click", () => {
    closeSheet(false);
    openQuestBook(runtime.overlay, questStorage, (route) => {
      if (route === "puzzle") void startLobbyMode(runtime, "puzzle");
      else openPveLobbyModal(runtime, stage => startLobbyMode(runtime, "stage", stage));
    });
  }));
  panel.querySelectorAll("[data-open-weekly-challenge]").forEach((button) => button.addEventListener("click", () => {
    closeSheet(false);
    runtime.onOpenWeeklyChallenge?.();
  }));
  panel.querySelector("#btn-logout")?.addEventListener("click", () => {
    closeSheet(false);
    if (PLATFORM.features.accounts) openLogoutConfirm(runtime);
  });
  // Resuming a saved game bypasses the picker. Keep the separate stage/research entry visible.
  const run = runtime.getSoloRun?.();
  const resumeStage = !isCrazyGames && !!run && run.phase !== "ended";
  if (resumeStage) panel.querySelector<HTMLElement>(".lobby-hero")!.dataset.kind = "resume";
  panel.querySelector("#menu-recommendation-btn")?.addEventListener("click", () => {
    closeSheet(false);
    if (recommendation.mode === "stage" && !isCrazyGames && !resumeStage) {
      openPveLobbyModal(runtime, (stage) => startLobbyMode(runtime, "stage", stage), recommendation.stage);
    } else {
      void startLobbyMode(runtime, recommendation.mode, recommendation.stage, recommendation.tutorialType);
    }
  });
  if (PLATFORM.features.solo && run && run.phase !== "ended") {
    const end = document.createElement("button"); end.type = "button";
    end.dataset.soloRunEnd = ""; end.textContent = soloRunText("endRun");
    end.addEventListener("click", () => { void runtime.onEndSoloRun?.().catch(error => {
      const status = panel.querySelector<HTMLElement>("[data-menu-status]");
      if (status) status.textContent = error instanceof Error ? error.message : soloRunText("settlementPending");
    }); });
    panel.querySelector(".lobby-hero-content > div")?.append(end);
  }

  const puzzleButton = panel.querySelector<HTMLButtonElement>("#menu-puzzle-btn");
  if (puzzleButton) {
    puzzleButton.hidden = !runtime.onOpenPuzzles;
    puzzleButton.disabled = !runtime.ready || runtime.busy || !runtime.onOpenPuzzles;
  }

  for (const button of panel.querySelectorAll<HTMLButtonElement>("[data-game-mode]")) {
    button.disabled = !runtime.ready || runtime.busy || (button.dataset.gameMode === "puzzle" && !runtime.onOpenPuzzles);
    button.addEventListener("click", () => {
      const mode = button.dataset.gameMode as LobbyMode | undefined;
      if (!mode || runtime.busy || !runtime.ready) return;
      closeSheet(false);
      // Safari는 누른 버튼에 포커스를 주지 않으므로, 여기서 연 창이 닫힐 때 돌아올 위치를 직접 정한다.
      button.focus({ preventScroll: true });
      if (mode === "stage") {
        openPveLobbyModal(runtime, (stage) => startLobbyMode(runtime, "stage", stage));
        return;
      }
      if (mode === "tutorial") {
        const tutorialType = (button.dataset.tutorialType as "basic" | "advanced") ?? "basic";
        void startLobbyMode(runtime, "tutorial", 1, tutorialType);
        return;
      }
      if (mode === "puzzle") {
        void startLobbyMode(runtime, "puzzle");
        return;
      }
      if (mode === "hotseat") {
        openHotseatMapSelection(runtime);
        return;
      }
      if (mode === "online") {
        void startLobbyMode(runtime, mode);
        return;
      }
    });
  }

  // 최초 접속 시 기본 튜토리얼 권장 팝업 1회 표시
}

/**
 * 메인 메뉴·인게임 메뉴 버튼·비차단 포기 확인 화면을 함께 만든다.
 */
export function createMainMenu(
  container: HTMLElement,
  metaRuntime: MetaRuntime,
  onStartMode: (mode: GameMode, selectedStage?: number, tutorialType?: "basic" | "advanced", mapId?: string) => Promise<void>,
  onReturnToMenu: () => Promise<void>,
  onConfirmAbandon: () => Promise<void>,
  onOpenPuzzles?: () => void,
): MainMenuRuntime {
  let confirmResumeVersion: number | null = null;
  let confirmOpenedAt: number | null = null;
  const overlay = document.createElement("section");
  overlay.className = "main-menu-overlay";
  if (PLATFORM.id === "poki" || PLATFORM.features.solo) overlay.inert = true;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "main-menu-title");
  overlay.innerHTML = `
    <div class="main-menu-panel"></div>
  `;

  const returnButton = document.createElement("button");
  returnButton.type = "button";
  returnButton.className = "return-menu-button";
  returnButton.textContent = I18nManager.t("ingame.menu_btn");
  returnButton.hidden = true;

  const pauseOverlay = document.createElement("section");
  pauseOverlay.className = "local-pause-overlay";
  pauseOverlay.hidden = true;
  pauseOverlay.setAttribute("role", "dialog");
  pauseOverlay.setAttribute("aria-modal", "true");
  pauseOverlay.setAttribute("aria-labelledby", "local-pause-title");
  pauseOverlay.innerHTML = `<div class="local-pause-panel"><header><h2 id="local-pause-title"></h2><button type="button" data-pause-close aria-label="${escapeHtml(I18nManager.t("common.close"))}">×</button></header><p data-pause-context></p><button type="button" data-pause-resume class="local-pause-primary"></button><button type="button" data-pause-settings></button><a href="./guide.html" target="_blank" rel="noopener noreferrer" data-pause-guide></a><button type="button" data-pause-return></button></div>`;
  const pauseResume = pauseOverlay.querySelector<HTMLButtonElement>("[data-pause-resume]")!;
  const pauseClose = pauseOverlay.querySelector<HTMLButtonElement>("[data-pause-close]")!;
  let pauseResumeVersion: number | null = null;
  let pauseOpenedAt: number | null = null;
  let confirmFromPause = false;
  const updatePauseCopy = () => {
    pauseOverlay.querySelector<HTMLElement>("#local-pause-title")!.textContent = uiText("pauseGame");
    pauseOverlay.querySelector<HTMLElement>("[data-pause-context]")!.textContent = runtime.getLocalMatchSummary?.() ?? I18nManager.t(runtime.isStageMatch?.() ? "lobby.mode_stage_short" : "lobby.mode_2p_short");
    pauseResume.textContent = I18nManager.t("ingame.continue_btn");
    pauseOverlay.querySelector<HTMLElement>("[data-pause-settings]")!.textContent = I18nManager.t("common.settings");
    pauseOverlay.querySelector<HTMLElement>("[data-pause-guide]")!.textContent = I18nManager.t("lobby.nav_guide");
    pauseOverlay.querySelector<HTMLElement>("[data-pause-return]")!.textContent = I18nManager.t("ingame.menu_btn");
  };

  const confirmOverlay = document.createElement("section");
  confirmOverlay.className =
    "match-result-overlay menu-confirm-overlay";
  confirmOverlay.hidden = true;
  confirmOverlay.setAttribute("role", "dialog");
  confirmOverlay.setAttribute("aria-modal", "true");
  confirmOverlay.setAttribute("aria-describedby", "menu-confirm-desc");
  confirmOverlay.setAttribute(
    "aria-labelledby",
    "menu-confirm-title",
  );
  confirmOverlay.innerHTML = `
    <div class="match-result-panel" style="max-width:380px; text-align:center; padding:24px;">
      <h1 id="menu-confirm-title" style="font-size:22px; font-weight:800; color:#ffe7a3; margin:0 0 10px 0;">${I18nManager.t("ingame.abandon_title")}</h1>
      <p id="menu-confirm-desc" style="font-size:13px; color:#94a3b8; margin:0 0 20px 0; line-height:1.5; word-break:keep-all;">${I18nManager.t("ingame.abandon_desc")}</p>
      <div class="match-result-actions" style="display:flex; gap:10px; justify-content:center;">
        <button type="button" data-menu-cancel style="flex:1; padding:10px 14px; font-weight:700; border-radius:8px; background:#334155; color:#f8fafc; border:none; cursor:pointer;">${I18nManager.t("ingame.continue_btn")}</button>
        <button type="button" data-menu-forfeit hidden style="flex:1; padding:10px 14px; font-weight:700; border-radius:8px; background:#b45309; color:white; border:none; cursor:pointer;">${I18nManager.t("ingame.friendly_forfeit_btn")}</button>
        <button type="button" data-menu-confirm style="flex:1; padding:10px 14px; font-weight:700; border-radius:8px; background:#ef4444; color:white; border:none; cursor:pointer; word-break:keep-all;">${I18nManager.t("ingame.menu_btn")}</button>
      </div>
    </div>
  `;
  const cancelButton =
    confirmOverlay.querySelector<HTMLButtonElement>(
      "[data-menu-cancel]",
    );
  const confirmButton =
    confirmOverlay.querySelector<HTMLButtonElement>(
      "[data-menu-confirm]",
    );
  const forfeitButton = confirmOverlay.querySelector<HTMLButtonElement>("[data-menu-forfeit]")!;
  const soloEndNote = document.createElement("p");
  soloEndNote.id = "solo-run-end-note";
  soloEndNote.className = "solo-run-end-note";
  soloEndNote.hidden = true;
  if (cancelButton === null || confirmButton === null) {
    throw new Error("메뉴 복귀 확인 버튼을 만들지 못했습니다.");
  }
  confirmButton.before(soloEndNote);

  const savedLoggedIn = localStorage.getItem("ca_logged_in_user") === "true";
  let initialProfile: UserProfile | null = null;
  if (savedLoggedIn) {
    const classicMmr = Number(localStorage.getItem("ca_local_classic_mmr") || localStorage.getItem("ca_local_mmr") || 1200);
    const strategyMmr = Number(localStorage.getItem("ca_local_strategy_mmr") || localStorage.getItem("ca_local_mmr") || 1200);
    const classicWins = Number(localStorage.getItem("ca_local_classic_wins") || 0);
    const classicDraws = Number(localStorage.getItem("ca_local_classic_draws") || 0);
    const classicLosses = Number(localStorage.getItem("ca_local_classic_losses") || 0);
    const strategyWins = Number(localStorage.getItem("ca_local_strategy_wins") || 0);
    const strategyDraws = Number(localStorage.getItem("ca_local_strategy_draws") || 0);
    const strategyLosses = Number(localStorage.getItem("ca_local_strategy_losses") || 0);
    initialProfile = {
      id: localStorage.getItem("ca_guest_user_uuid") || "local_guest",
      nickname: localStorage.getItem("ca_local_nickname") || "알까기플레이어",
      mmr: classicMmr,
      classicMmr,
      strategyMmr,
      wins: classicWins + strategyWins,
      losses: classicLosses + strategyLosses,
      draws: classicDraws + strategyDraws,
      classicWins,
      classicDraws,
      classicLosses,
      strategyWins,
      strategyDraws,
      strategyLosses,
    };
  }

  const runtime: MainMenuRuntime = {
    overlay,
    returnButton,
    confirmOverlay,
    pauseOverlay,
    metaRuntime,
    piecePreviewServices: null,
    ready: false,
    busy: false,
    visible: true,
    confirming: false,
    selectedHotseatMapId: DEFAULT_HOTSEAT_MAP_ID,
    userProfile: initialProfile,
    onStartMode,
    onOpenPuzzles,
    onReturnToMenu,
    onConfirmAbandon,
  };

  const retryStage = (): boolean => PLATFORM.features.solo && runtime.isStageMatch?.() === true
    && !!runtime.getSoloRun?.() && runtime.getSoloRun?.()?.phase !== "ended";
  const confirmLabel = (): string => retryStage() ? soloRunText("endRun") : I18nManager.t(abandonConfirmKey());
  const abandonDescription = (): string => {
    const points = runtime.getPendingStagePoints?.() ?? 0;
    if (retryStage()) return soloRunText("returnWarning", { stage: runtime.getSoloRun?.()?.stage ?? 1 });
    return points > 0
      ? I18nManager.t("ingame.abandon_stage_points_desc", { points })
      : I18nManager.t("ingame.abandon_desc");
  };
  const abandonConfirmKey = (): string => runtime.canForfeitRound?.()
    ? "ingame.friendly_leave_btn"
    : runtime.isStageMatch?.() ? "ingame.stage_end_btn" : "ingame.menu_btn";
  renderMainMenu(runtime);
  I18nManager.subscribe(() => {
    if (!pauseOverlay.hidden) updatePauseCopy();
    returnButton.textContent = I18nManager.t("ingame.menu_btn");
    const confirmH1 = confirmOverlay.querySelector("#menu-confirm-title");
    if (confirmH1) confirmH1.textContent = retryStage() ? soloRunText("matchMenu") : I18nManager.t(runtime.canForfeitRound?.() ? "ingame.friendly_confirm_title" : "ingame.abandon_title");
    const confirmDesc = confirmOverlay.querySelector("#menu-confirm-desc");
    if (confirmDesc) confirmDesc.textContent = runtime.canForfeitRound?.() ? I18nManager.t("ingame.friendly_forfeit_desc") : abandonDescription();
    const cancelBtn = confirmOverlay.querySelector("[data-menu-cancel]");
    if (cancelBtn) cancelBtn.textContent = retryStage() ? soloRunText("continueRun") : I18nManager.t("ingame.continue_btn");
    const confirmBtn = confirmOverlay.querySelector("[data-menu-confirm]");
    if (confirmBtn) confirmBtn.textContent = confirmLabel();
    forfeitButton.textContent = retryStage() ? soloRunText("menu") : I18nManager.t("ingame.friendly_forfeit_btn");
    soloEndNote.hidden = !retryStage();
    soloEndNote.textContent = soloRunText("endDescription", { points: runtime.getPendingStagePoints?.() ?? 0 });

    if (runtime.visible) {
      renderMainMenu(runtime);
    }
  });
  overlay.addEventListener("keydown", (event) => {
    if (overlay.querySelector(".cosmetic-shop[open]")) return;
    if (event.code !== "Tab") {
      if (event.code === "Escape") {
        const dialog = overlay.querySelector<HTMLDialogElement>(".lobby-fit-dialog[open]");
        if (dialog) dialog.close();
        else if (runtime.shopLoginSku && (event.target as HTMLElement).closest(".main-menu-panel")) {
          overlay.querySelector<HTMLButtonElement>("#auth-tab-guest")?.click();
        }
        event.preventDefault();
      }
      return;
    }
    if (overlay.querySelector(".lobby-fit-dialog[open]")) return;
    const focusable = [...overlay.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
    )].filter(element => element.tabIndex >= 0 && !element.closest('[hidden], [inert]')
      && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const index = focusable.indexOf(document.activeElement as HTMLElement);
    if (index < 0 || (event.shiftKey ? index === 0 : index === focusable.length - 1)) {
      event.preventDefault();
      focusable[event.shiftKey ? focusable.length - 1 : 0].focus();
    }
  });

  const resumeLocalPause = () => {
    if (pauseOverlay.hidden) return;
    if (pauseOpenedAt !== null) runtime.onResumeSoloConfirm?.(performance.now() - pauseOpenedAt);
    pauseOpenedAt = null;
    pauseOverlay.hidden = true;
    runtime.confirming = false;
    if (pauseResumeVersion !== null) gameplay.enter("pause-resume", pauseResumeVersion);
    pauseResumeVersion = null;
    confirmResumeVersion = null;
    returnButton.focus();
  };
  pauseResume.addEventListener("click", resumeLocalPause);
  pauseClose.addEventListener("click", resumeLocalPause);
  pauseOverlay.querySelector("[data-pause-settings]")?.addEventListener("click", () => openSettingsModal(pauseOverlay, () => runtime.userProfile));
  pauseOverlay.addEventListener("keydown", event => {
    if ((event.target as HTMLElement).closest(".settings-modal-overlay")) return;
    if (event.key === "Escape") { event.preventDefault(); resumeLocalPause(); }
    if (event.key === "Tab") {
      const actions = [...pauseOverlay.querySelectorAll<HTMLElement>('button, a[href]')].filter(element => element.getClientRects().length > 0);
      const index = actions.indexOf(document.activeElement as HTMLElement);
      if (actions.length && (index < 0 || (event.shiftKey ? index === 0 : index === actions.length - 1))) {
        event.preventDefault(); actions[index < 0 ? 0 : event.shiftKey ? actions.length - 1 : 0].focus();
      }
    }
    event.stopPropagation();
  });
  const openAbandonConfirm = (fromPause = false) => {
    if (runtime.busy || runtime.visible || (runtime.confirming && !fromPause)) {
      return;
    }
    confirmFromPause = fromPause;
    if (fromPause) pauseOverlay.hidden = true;
    const heading =
      confirmOverlay.querySelector<HTMLHeadingElement>(
        "#menu-confirm-title",
      );
    const canForfeit = runtime.canForfeitRound?.() === true;
    if (retryStage()) {
      confirmOverlay.dataset.soloRunConfirm = "";
      cancelButton.before(forfeitButton);
      confirmButton.setAttribute("aria-describedby", soloEndNote.id);
    } else {
      delete confirmOverlay.dataset.soloRunConfirm;
      forfeitButton.before(cancelButton);
      confirmButton.removeAttribute("aria-describedby");
    }
    forfeitButton.hidden = !canForfeit && !retryStage();
    forfeitButton.textContent = retryStage() ? soloRunText("menu") : I18nManager.t("ingame.friendly_forfeit_btn");
    confirmButton.textContent = confirmLabel();
    if (heading !== null) heading.textContent = retryStage() ? soloRunText("matchMenu") : I18nManager.t(canForfeit ? "ingame.friendly_confirm_title" : "ingame.abandon_title");
    const desc =
      confirmOverlay.querySelector<HTMLParagraphElement>(
        "#menu-confirm-desc",
      );
    if (desc !== null) {
      desc.textContent = canForfeit ? I18nManager.t("ingame.friendly_forfeit_desc") : abandonDescription();
    }
    cancelButton.textContent = retryStage() ? soloRunText("continueRun") : I18nManager.t("ingame.continue_btn");
    soloEndNote.hidden = !retryStage();
    soloEndNote.textContent = soloRunText("endDescription", { points: runtime.getPendingStagePoints?.() ?? 0 });
    runtime.confirming = true;
    if (!fromPause) confirmOpenedAt = performance.now();
    confirmResumeVersion = fromPause ? null : gameplay.leave("confirm-open");
    runtime.confirmOverlay.hidden = false;
    cancelButton.focus();
  };
  returnButton.addEventListener("click", () => {
    if (PLATFORM.id === "web" && (runtime.isLocalMatch?.() ?? runtime.isStageMatch?.() === true)) {
      if (runtime.busy || runtime.visible || runtime.confirming) return;
      updatePauseCopy();
      runtime.confirming = true;
      pauseOpenedAt = performance.now();
      pauseResumeVersion = gameplay.leave("local-pause-open");
      pauseOverlay.hidden = false;
      pauseResume.focus();
      return;
    }
    openAbandonConfirm();
  });
  pauseOverlay.querySelector("[data-pause-return]")?.addEventListener("click", () => openAbandonConfirm(true));
  cancelButton.addEventListener("click", () => {
    if (!runtime.confirming || cancelButton.disabled) return;
    if (confirmFromPause) {
      confirmFromPause = false;
      runtime.confirmOverlay.hidden = true;
      pauseOverlay.hidden = false;
      confirmResumeVersion = null;
      pauseResume.focus();
      return;
    }
    if (confirmOpenedAt !== null) runtime.onResumeSoloConfirm?.(performance.now() - confirmOpenedAt);
    confirmOpenedAt = null;
    runtime.confirming = false;
    runtime.confirmOverlay.hidden = true;
    runtime.returnButton.focus();
    if (confirmResumeVersion !== null) gameplay.enter("confirm-cancel", confirmResumeVersion);
    confirmResumeVersion = null;
  });
  forfeitButton.addEventListener("click", () => {
    if (retryStage() && !runtime.busy) {
      forfeitButton.disabled = true;
      void returnToMainMenu(runtime).finally(() => { forfeitButton.disabled = false; });
      return;
    }
    if (runtime.busy || !runtime.canForfeitRound?.() || !runtime.onForfeitRound) return;
    forfeitButton.disabled = true;
    confirmButton.disabled = true;
    cancelButton.disabled = true;
    void runtime.onForfeitRound().then(() => {
      runtime.confirming = false;
      confirmOpenedAt = null;
      runtime.confirmOverlay.hidden = true;
      confirmResumeVersion = null;
      forfeitButton.disabled = false;
      confirmButton.disabled = false;
      cancelButton.disabled = false;
    }, (error: unknown) => {
      console.error(error);
      forfeitButton.disabled = false;
      confirmButton.disabled = false;
      cancelButton.disabled = false;
    });
  });
  confirmButton.addEventListener("click", () => {
    if (runtime.busy) {
      return;
    }
    confirmButton.disabled = true;
    cancelButton.disabled = true;
    void runtime.onConfirmAbandon().then(
      () => {
        pauseOpenedAt = null;
        pauseResumeVersion = null;
        confirmFromPause = false;
        runtime.confirming = false;
        confirmOpenedAt = null;
        runtime.confirmOverlay.hidden = true;
        confirmButton.disabled = false;
        cancelButton.disabled = false;
      },
      (error: unknown) => {
        const fullError =
          error instanceof Error
            ? (error.stack ?? error.message)
            : String(error);
        console.error(fullError);
        const heading =
          confirmOverlay.querySelector<HTMLHeadingElement>(
            "#menu-confirm-title",
          );
        if (heading !== null) {
          heading.textContent = I18nManager.t("ingame.return_menu_failed");
        }
        confirmButton.disabled = false;
        cancelButton.disabled = false;
        cancelButton.focus();
      },
    );
  });
  confirmOverlay.addEventListener("keydown", (event) => {
    if (event.code === "Escape") {
      event.preventDefault();
      cancelButton.click();
    } else if (event.code === "Tab") {
      const actions = [...confirmOverlay.querySelectorAll<HTMLButtonElement>("button:not([hidden]):not(:disabled)")];
      const index = actions.indexOf(document.activeElement as HTMLButtonElement);
      if (actions.length > 0 && (index < 0 || (event.shiftKey ? index === 0 : index === actions.length - 1))) {
        event.preventDefault();
        actions[index < 0 ? 0 : event.shiftKey ? actions.length - 1 : 0].focus();
      }
    }
    event.stopPropagation();
  });

  container.append(returnButton, overlay, pauseOverlay, confirmOverlay);
  renderMainMenu(runtime);
  return runtime;
}
