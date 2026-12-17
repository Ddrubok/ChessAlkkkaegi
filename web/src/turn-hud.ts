import { uiText } from "./ui-text";
import type { PieceSide } from "./layout";
import type { TurnRuntime } from "./turn";
import { tutorialManager } from "./tutorial";
import { I18nManager } from "./i18n";

export interface TurnHudRuntime {
  element: HTMLElement;
  objectiveBadge: HTMLElement;
  readonly remainingSeconds: number | null;
  syncOpponentClock: (seconds: number) => void;
  update: (now: number, frameDelta: number) => void;
  reset: () => void;
  destroy: () => void;
}

export interface TurnHudOptions {
  getGameMode: () => string;
  getMySide: () => PieceSide | null;
  isMenuVisible?: () => boolean;
  isOnlineReady?: () => boolean;
  onTimeoutLaunch?: () => void;
  getTrackedObjective?: () => string | null;
  hasTurnTimeLimit?: () => boolean;
}

export const TURN_TIME_LIMIT_SECONDS = 20.0;

/**
 * 게임 상단에 표시되는 턴 인디케이터, 20초 카운트다운 타이머, 정착 가속 배지 HUD
 */
export function createTurnHud(
  parent: HTMLElement,
  turnRuntime: TurnRuntime,
  options: TurnHudOptions,
): TurnHudRuntime {
  const container = document.createElement("div");
  container.className = "turn-hud-container";

  const mainBadge = document.createElement("div");
  mainBadge.className = "turn-hud-badge";
  mainBadge.style.cssText = `
    background: rgba(15, 23, 42, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 0.65rem;
    padding: 0 10px;
    height: 34px;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    backdrop-filter: blur(4px);
    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.4);
  `;

  const sideIndicator = document.createElement("div");
  sideIndicator.className = "turn-hud-side";
  sideIndicator.style.cssText = `
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.02em;
  `;

  const timerWrapper = document.createElement("div");
  timerWrapper.className = "turn-hud-timer-wrap";
  timerWrapper.style.cssText = `
    display: flex;
    align-items: center;
    gap: 6px;
  `;

  const timerText = document.createElement("span");
  timerText.className = "turn-hud-timer-text";
  timerText.style.cssText = `
    font-size: 13px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    min-width: 32px;
    text-align: right;
  `;

  const progressBarTrack = document.createElement("div");
  progressBarTrack.className = "turn-hud-progress-track";
  progressBarTrack.style.cssText = `
    width: 36px;
    height: 5px;
    background: rgba(51, 65, 85, 0.8);
    border-radius: 3px;
    overflow: hidden;
  `;

  const progressBarFill = document.createElement("div");
  progressBarFill.style.cssText = `
    width: 100%;
    height: 100%;
    background: #22c55e;
    transition: width 0.1s linear, background-color 0.3s;
    border-radius: 3px;
  `;
  progressBarTrack.appendChild(progressBarFill);

  timerWrapper.appendChild(timerText);
  timerWrapper.appendChild(progressBarTrack);

  mainBadge.appendChild(sideIndicator);
  mainBadge.appendChild(timerWrapper);
  container.appendChild(mainBadge);

  // 정착 5초 초과 시 등장하는 가속 인디케이터 배지
  const accelBadge = document.createElement("div");
  accelBadge.style.cssText = `
    background: #c2410c;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 10px;
    border-radius: 6px;
    display: none;
    align-items: center;
    gap: 4px;
  `;
  accelBadge.innerHTML = `<span id="accel-text">${uiText("acceleration", {speed:"1.0"})}</span>`;
  container.appendChild(accelBadge);

  const objectiveBadge = document.createElement("div");
  objectiveBadge.className = "mastery-hud-objective";
  objectiveBadge.hidden = true;
  const objectiveText = document.createElement("span");
  objectiveBadge.appendChild(objectiveText);
  container.appendChild(objectiveBadge);

  parent.appendChild(container);

  let remainingSeconds = TURN_TIME_LIMIT_SECONDS;
  let lastSide: PieceSide | null = null;
  let timeoutTriggered = false;
  let suspended = false;
  let waitingForOpponentClock = true;
  let sideContent = "";
  let sideIsHtml = false;
  let borderColor = "";
  let timerColor = "";
  const setBorderColor = (value: string): void => {
    if (borderColor === value) return;
    borderColor = value;
    mainBadge.style.borderColor = value;
  };
  const setTimerColor = (value: string): void => {
    if (timerColor === value) return;
    timerColor = value;
    timerText.style.color = value;
    progressBarFill.style.backgroundColor = value;
  };
  const setSide = (value: string, html = false): void => {
    if (sideContent === value && sideIsHtml === html) return;
    sideContent = value;
    sideIsHtml = html;
    if (html) sideIndicator.innerHTML = value;
    else sideIndicator.textContent = value;
  };

  // A new board can start on the same side as the previous game.
  const reset = (): void => {
    remainingSeconds = TURN_TIME_LIMIT_SECONDS;
    lastSide = null;
    timeoutTriggered = false;
    suspended = false;
  };

  const update = (_now: number, frameDelta: number): void => {
    const gameMode = options.getGameMode();
    const timed = options.hasTurnTimeLimit?.() ?? true;
    // 경기 종료 또는 메인 메뉴가 열려있는 경우 숨김
    if (turnRuntime.phase === "match-over" || options.isMenuVisible?.() ||
      (gameMode === "online" && options.isOnlineReady?.() === false)) {
      suspended = true;
      waitingForOpponentClock = true;
      if (container.style.display !== "none") container.style.display = "none";
      if (!objectiveBadge.hidden) objectiveBadge.hidden = true;
      if (objectiveBadge.parentElement?.matches(".puzzle-ui-mastery-slot") && !objectiveBadge.parentElement.hidden) objectiveBadge.parentElement.hidden = true;
      return;
    }
    // Waiting for connection/menu dismissal must not spend the resumed turn.
    if (suspended) frameDelta = 0;
    suspended = false;
    if (container.style.display !== "flex") container.style.display = "flex";
    const isPuzzle = gameMode === "puzzle";
    const objectiveHost = isPuzzle ? document.querySelector<HTMLElement>(".puzzle-ui-overlay[data-screen=\"playing\"] [data-mastery-slot]") : null;
    const desiredObjectiveHost = objectiveHost ?? container;
    if (objectiveBadge.parentElement !== desiredObjectiveHost) desiredObjectiveHost.appendChild(objectiveBadge);
    const objective = options.getTrackedObjective?.() ?? null;
    if (objectiveBadge.hidden !== (objective === null)) objectiveBadge.hidden = objective === null;
    if (objectiveHost && objectiveHost.hidden !== (objective === null)) objectiveHost.hidden = objective === null;
    if (objectiveText.textContent !== (objective ?? "")) objectiveText.textContent = objective ?? "";

    const mainDisplay = isPuzzle || (gameMode === "stage" && (!timed || turnRuntime.phase === "settling")) ? "none" : "inline-flex";
    if (mainBadge.style.display !== mainDisplay) mainBadge.style.display = mainDisplay;
    const mySide = options.getMySide();
    const currentSide = turnRuntime.currentSide;

    // 진영이 바뀌면 새 턴의 타이머 리셋 (새 게임은 reset()에서 초기화)
    if (lastSide !== currentSide) {
      lastSide = currentSide;
      waitingForOpponentClock = true;
      remainingSeconds = TURN_TIME_LIMIT_SECONDS;
      timeoutTriggered = false;
    }

    // 턴 인디케이터 텍스트 및 스타일 갱신
    const isOnline = gameMode === "online";
    const isTutorial = gameMode === "tutorial";
    const isMyTurn = isOnline ? mySide === currentSide : true;
    // 새 턴·재연결의 첫 표본이 오기 전에는 지난 시간을 잠깐 보여 주지 않는다.
    const timerVisibility = !isMyTurn && waitingForOpponentClock ? "hidden" : "";
    if (timerWrapper.style.visibility !== timerVisibility) timerWrapper.style.visibility = timerVisibility;

    if (turnRuntime.phase === "settling") {
      setSide(uiText("settling"));
      if (timerWrapper.style.display !== "none") timerWrapper.style.display = "none";
      setBorderColor("rgba(148, 163, 184, 0.3)");
    } else if (isTutorial) {
      if (tutorialManager.tutorialType === "basic" || !tutorialManager.isMatchStep) {
        if (timerWrapper.style.display !== "none") timerWrapper.style.display = "none";
        setSide(I18nManager.t(tutorialManager.isMatchStep
          ? currentSide === "white" ? "ingame.my_turn" : "ingame.opponent_turn"
          : "ingame.unlimited_time"));
        setBorderColor("rgba(56, 189, 248, 0.3)");
      } else {
        if (timerWrapper.style.display !== "flex") timerWrapper.style.display = "flex";
        setSide(`<span style="color:#22c55e;">${I18nManager.t("ingame.time_limited")}</span>`, true);
        setBorderColor("rgba(34, 197, 94, 0.4)");
      }
    } else if (isOnline || gameMode === "stage" || gameMode === "weekly") {
      if (timerWrapper.style.display !== "flex") timerWrapper.style.display = "flex";
      if (isOnline ? isMyTurn : currentSide === "white") {
        setSide(`<span style="color:#22c55e;">${I18nManager.t("ingame.my_turn")}</span> <span style="color:#94a3b8; font-size:12px;">(${currentSide === "white" ? "W" : "B"})</span>`, true);
        setBorderColor("rgba(34, 197, 94, 0.4)");
      } else {
        setSide(`<span style="color:#38bdf8;">${I18nManager.t("ingame.opponent_turn")}</span> <span style="color:#94a3b8; font-size:12px;">(${currentSide === "white" ? "W" : "B"})</span>`, true);
        setBorderColor("rgba(56, 189, 248, 0.3)");
      }
    } else {
      if (timerWrapper.style.display !== "flex") timerWrapper.style.display = "flex";
      const sideName = currentSide === "white" ? I18nManager.t("ingame.turn_white") : I18nManager.t("ingame.turn_black");
      setSide(`<span style="color:${currentSide === "white" ? "#f8fafc" : "#94a3b8"};">${sideName}</span>`, true);
      setBorderColor(currentSide === "white" ? "rgba(248, 250, 252, 0.3)" : "rgba(148, 163, 184, 0.3)");
    }

    // 기초는 시간 압박 없이, 심화 마지막 대전에서 기존 제한 시간을 사용한다.
    if (!timed) timerWrapper.style.display = "none";
    if (timed && turnRuntime.phase === "ready" && (!isTutorial || (tutorialManager.tutorialType === "advanced" && tutorialManager.isMatchStep))) {
      remainingSeconds = Math.max(0, remainingSeconds - frameDelta);

      // 타임아웃 발생 처리
      if (remainingSeconds <= 0 && !timeoutTriggered) {
        timeoutTriggered = true;
        if (isMyTurn && options.onTimeoutLaunch) {
          options.onTimeoutLaunch();
        }
      }
    } else if (turnRuntime.phase === "settling") {
      // 발사 후 정착 중일 때는 직전 잔여시간 유지
    }

    // 타이머 텍스트 및 프로그레스 바 색상
    const displaySeconds = Math.ceil(remainingSeconds);
    const timerLabel = `${displaySeconds}s`;
    if (timerText.textContent !== timerLabel) timerText.textContent = timerLabel;

    const progressRatio = Math.max(0, Math.min(1, remainingSeconds / TURN_TIME_LIMIT_SECONDS));
    const progressWidth = `${(progressRatio * 100).toFixed(1)}%`;
    if (progressBarFill.style.width !== progressWidth) progressBarFill.style.width = progressWidth;

    if (remainingSeconds <= 5.0) {
      setTimerColor("#ef4444");
      const animation = turnRuntime.phase === "ready" ? "pulse 0.8s infinite" : "none";
      if (timerText.style.animation !== animation) timerText.style.animation = animation;
    } else if (remainingSeconds <= 10.0) {
      setTimerColor("#eab308");
      if (timerText.style.animation !== "none") timerText.style.animation = "none";
    } else {
      setTimerColor("#22c55e");
      if (timerText.style.animation !== "none") timerText.style.animation = "none";
    }

    // 발사 후 5초 초과 정착 가속 인디케이터 배지
    if (!isPuzzle && turnRuntime.phase === "settling" && turnRuntime.settleSeconds > 5.0) {
      const accel = Math.min(4.5, 1.0 + (turnRuntime.settleSeconds - 5.0) * 0.7);
      if (accelBadge.style.display !== "flex") accelBadge.style.display = "flex";
      const accelTextEl = accelBadge.querySelector("#accel-text");
      if (accelTextEl) {
        const accelText = uiText("acceleration", {speed:accel.toFixed(1)});
        if (accelTextEl.textContent !== accelText) accelTextEl.textContent = accelText;
      }
    } else {
      if (accelBadge.style.display !== "none") accelBadge.style.display = "none";
    }
  };

  const destroy = (): void => {
    objectiveBadge.remove();
    container.remove();
  };

  return {
    element: container,
    objectiveBadge,
    get remainingSeconds() {
      return !suspended && lastSide === turnRuntime.currentSide ? remainingSeconds : null;
    },
    syncOpponentClock(seconds) {
      if (options.getGameMode() === "online" && lastSide === turnRuntime.currentSide &&
          lastSide !== options.getMySide() && !suspended && turnRuntime.phase === "ready") {
        remainingSeconds = seconds;
        waitingForOpponentClock = false;
      }
    },
    update,
    reset,
    destroy,
  };
}
