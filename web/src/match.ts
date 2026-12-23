import { uiText } from "./ui-text";
import { gameplay } from "./poki-sdk";
import type { PieceSide } from "./layout";
import type { GameMode } from "./game-mode";
import type { CardId, UpgradeCard } from "./cards";
import { I18nManager } from "./i18n";
import { beginResultMotion, closeResultMotion } from './result-motion';
import { PLATFORM } from './platform';
import { presentCard, type CardPreview } from './crazygames-progression';
import { soloRunText } from './solo-run-copy';
import { stageResultReason } from './stage-result-copy';
import './crazygames-progression.css';
import './feedback-cards.css';

function progressionText(ko: string, en: string): string {
  return I18nManager.getLanguage() === 'ko' ? ko : en;
}

function addCardLine(parent: HTMLElement, className: string, value: string): void {
  const line = document.createElement('span');
  line.className = className;
  line.textContent = value;
  parent.append(line);
}

export interface RemainingPieceCounts {
  // 판에 남아 있는 백 말 수다.
  white: number;
  // 판에 남아 있는 흑 말 수다.
  black: number;
}

export type MatchWinner = PieceSide | "draw";

export interface MatchRuntime {
  // An old async action must not close a newer recovery/result presentation.
  presentationVersion?: number;
  // 게임 입력 위에 놓여 결과 확인 전까지 포인터를 차단하는 전체 화면 요소다.
  overlay: HTMLElement;
  // 결과 종류를 제목 위의 작은 문구로 구분하는 요소다.
  resultKicker: HTMLParagraphElement;
  // 승리 진영을 한국어로 표시하는 제목 요소다.
  winnerHeading: HTMLHeadingElement;
  // 런 정산액 또는 완주 감사 문구를 제목과 버튼 사이에 표시하는 영역이다.
  resultDetails: HTMLElement;
  actionStatus: HTMLElement;
  // 새 판 준비를 한 번만 요청하는 다시 시작 버튼이다.
  restartButton: HTMLButtonElement;
  // 스테이지 패배 뒤 영구 메타를 보존하고 메인 메뉴로 돌아가는 보조 버튼이다.
  menuButton: HTMLButtonElement;
  // 스테이지 승리 때 별도 진행 버튼 대신 표시할 강화 카드 버튼 영역이다.
  cardChoices: HTMLElement;
  // 현재 결과 화면에 표시된 승리 진영이며 진행 중이면 null이다.
  winner: MatchWinner | null;
  // 중복 재시작 요청을 막는 비동기 작업 상태다.
  restarting: boolean;
  // 현재 결과의 다시 시작 또는 다음 스테이지 인플레이스 재생성 작업이다.
  onRestart: () => Promise<void>;
  // 현재 승리 화면에서 선택한 카드 효과와 다음 스테이지 준비를 함께 수행한다.
  onCardSelected: ((cardId: CardId) => Promise<void>) | null;
  // 스테이지 패배 결과에서 런을 정리하고 메인 메뉴를 표시하는 연결점이다.
  onReturnToMenu: (() => Promise<void>) | null;
}

export interface StageRunResultCopy {
  // 일반 종료 화면에만 제목 위에 표시할 작은 문구다.
  kicker: string | null;
  // 패배·이탈 스테이지 또는 완주 축하를 표시하는 큰 제목이다.
  heading: string;
  // 획득 포인트 또는 완주 안내를 순서대로 표시하는 본문 문구다.
  detailLines: readonly string[];
  // 런 종료 뒤 메인 메뉴 이동 버튼 문구다.
  buttonLabel: string;
}

/**
 * 정착과 낙하 제거가 끝난 뒤 남은 말 수와 발사 진영으로 승자를 결정한다.
 */
export function determineMatchWinner(
  remaining: RemainingPieceCounts,
  _launchingSide: PieceSide,
): MatchWinner | null {
  if (remaining.white > 0 && remaining.black > 0) {
    return null;
  }
  if (remaining.white === 0 && remaining.black === 0) {
    return "draw";
  }
  return remaining.white === 0 ? "black" : "white";
}

/**
 * 결과 표시와 인플레이스 재시작 버튼을 가진 접근 가능한 오버레이를 만든다.
 */
export function createMatchRuntime(
  container: HTMLElement,
  onRestart: () => Promise<void>,
): MatchRuntime {
  const overlay = document.createElement("section");
  overlay.className = "match-result-overlay";
  overlay.hidden = true;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "match-result-title");
  overlay.innerHTML = `
    <div class="match-result-panel">
      <p data-match-result-kicker>${I18nManager.t("ingame.game_over")}</p>
      <h1 id="match-result-title" tabindex="-1"></h1>
      <div class="match-result-details" data-match-result-details hidden></div>
      <div class="match-card-choices" hidden></div>
      <p class="match-action-status" role="status" aria-live="polite" hidden></p>
      <div class="match-result-actions">
        <button type="button" data-match-restart>${I18nManager.t("ingame.restart_btn")}</button>
        <button type="button" data-match-menu hidden>${I18nManager.t("ingame.menu_btn")}</button>
      </div>
    </div>
  `;
  const resultKicker =
    overlay.querySelector<HTMLParagraphElement>(
      "[data-match-result-kicker]",
    );
  const winnerHeading =
    overlay.querySelector<HTMLHeadingElement>("#match-result-title");
  const resultDetails =
    overlay.querySelector<HTMLElement>(
      "[data-match-result-details]",
    );
  const actionStatus = overlay.querySelector<HTMLElement>(".match-action-status");
  const restartButton =
    overlay.querySelector<HTMLButtonElement>("[data-match-restart]");
  const menuButton =
    overlay.querySelector<HTMLButtonElement>("[data-match-menu]");
  const cardChoices =
    overlay.querySelector<HTMLElement>(".match-card-choices");
  if (
    actionStatus === null ||
    resultKicker === null ||
    winnerHeading === null ||
    resultDetails === null ||
    restartButton === null ||
    menuButton === null ||
    cardChoices === null
  ) {
    throw new Error("대국 결과 화면의 필수 요소를 만들지 못했습니다.");
  }
  const runtime: MatchRuntime = {
    overlay,
    resultKicker,
    winnerHeading,
    resultDetails,
    actionStatus,
    restartButton,
    menuButton,
    cardChoices,
    winner: null,
    restarting: false,
    onRestart,
    onCardSelected: null,
    onReturnToMenu: null,
  };
  restartButton.addEventListener("click", () => {
    if (runtime.restarting) {
      return;
    }
    runtime.restarting = true;
    const presentation = runtime.presentationVersion;
    restartButton.disabled = true;
    restartButton.textContent = uiText("preparing");
    actionStatus.hidden = true;
    menuButton.disabled = true;
    void Promise.resolve().then(() => runtime.onRestart()).then(
      () => {
        if (runtime.presentationVersion !== presentation) return;
        runtime.winner = null;
        runtime.restarting = false;
        restartButton.disabled = false;
        menuButton.disabled = false;
        restartButton.textContent = I18nManager.t("ingame.restart_btn");
        closeResultMotion(overlay);
        overlay.hidden = true;
      },
      (error: unknown) => {
        if (runtime.presentationVersion !== presentation) return;
        const fullError =
          error instanceof Error
            ? (error.stack ?? error.message)
            : String(error);
        console.error(fullError);
        runtime.restarting = false;
        restartButton.disabled = false;
        menuButton.disabled = false;
        restartButton.textContent = I18nManager.t("tier.retry");
        actionStatus.hidden = false;
        actionStatus.textContent = uiText("restartFailed");
      },
    );
  });
  menuButton.addEventListener("click", () => {
    if (
      runtime.restarting ||
      runtime.onReturnToMenu === null
    ) {
      return;
    }
    runtime.restarting = true;
    const presentation = runtime.presentationVersion;
    restartButton.disabled = true;
    menuButton.disabled = true;
    menuButton.textContent = uiText("moving");
    actionStatus.hidden = true;
    const returnToMenu = runtime.onReturnToMenu;
    void Promise.resolve().then(returnToMenu).then(
      () => {
        if (runtime.presentationVersion !== presentation) return;
        runtime.winner = null;
        runtime.restarting = false;
        restartButton.disabled = false;
        menuButton.disabled = false;

        menuButton.textContent = I18nManager.t("ingame.menu_btn");
        closeResultMotion(overlay);
        overlay.hidden = true;
      },
      (error: unknown) => {
        if (runtime.presentationVersion !== presentation) return;
        const fullError =
          error instanceof Error
            ? (error.stack ?? error.message)
            : String(error);
        console.error(fullError);
        runtime.restarting = false;
        restartButton.disabled = false;
        menuButton.disabled = false;

        menuButton.textContent = I18nManager.t("tier.retry");
        actionStatus.hidden = false;
        actionStatus.textContent = uiText("menuFailed");
      },
    );
  });
  overlay.addEventListener("keydown", (event) => {
    if (event.code === "Escape") {
      event.preventDefault();
      if (overlay.dataset.soloRunState && !menuButton.disabled && !menuButton.hidden) { menuButton.click(); return; }
      const firstCard =
        cardChoices.querySelector<HTMLButtonElement>("button");
      const target = firstCard ?? (restartButton.hidden ? menuButton : restartButton);
      if (!target.disabled && !target.closest("[hidden]")) target.focus();
    } else if (event.code === "Tab") {
      event.preventDefault();
      const focusableButtons = [
        ...overlay.querySelectorAll<HTMLElement>("button, summary"),
      ].filter(
        (element) => !element.closest("[hidden]") && !(element instanceof HTMLButtonElement && element.disabled) && element.getClientRects().length > 0,
      );
      if (focusableButtons.length > 0) {
        event.preventDefault();
        const currentIndex = focusableButtons.indexOf(
          document.activeElement as HTMLElement,
        );
        const direction = event.shiftKey ? -1 : 1;
        const nextIndex =
          currentIndex < 0
            ? event.shiftKey
              ? focusableButtons.length - 1
              : 0
            : (currentIndex +
                direction +
                focusableButtons.length) %
              focusableButtons.length;
        focusableButtons[nextIndex].focus();
      }
    }
    event.stopPropagation();
  });
  container.append(overlay);
  I18nManager.subscribe(() => {
    if (runtime.overlay.dataset.soloRunState) return;
    if (!runtime.restartButton.hidden) {
      runtime.restartButton.textContent = I18nManager.t("ingame.restart_btn");
    }
    if (!runtime.menuButton.hidden && runtime.menuButton.textContent !== I18nManager.t("ingame.go_to_main")) {
      runtime.menuButton.textContent = I18nManager.t("ingame.menu_btn");
    }
  });
  return runtime;
}

/**
 * 승자를 표시하고 다시 시작 버튼으로 초점을 옮겨 게임 입력을 결과 화면에 가둔다.
 */
export function showMatchResult(
  runtime: MatchRuntime,
  winner: MatchWinner,
  gameMode: GameMode,
  stageNumber: number,
  onRestart: () => Promise<void>,
  upgradeCards: readonly UpgradeCard[] = [],
  onCardSelected: ((cardId: CardId) => Promise<void>) | null = null,
  onReturnToMenu: (() => Promise<void>) | null = null,
  localSide: PieceSide | null = null,
  cardPreviews: Partial<Record<CardId, CardPreview>> = {},
): void {
  gameplay.leave("match-result");
  runtime.presentationVersion = (runtime.presentationVersion ?? 0) + 1;
  delete runtime.overlay.dataset.soloRunState;
  runtime.overlay.classList.remove("weekly-result-open");
  runtime.overlay.classList.toggle('cg-progression', gameMode === 'stage' && (PLATFORM.features.solo || upgradeCards.length > 0));
  runtime.winner = winner;
  runtime.restarting = false;
  runtime.onRestart = onRestart;
  runtime.onCardSelected = onCardSelected;
  runtime.onReturnToMenu = onReturnToMenu;
  runtime.resultKicker.hidden = false;
  runtime.resultKicker.textContent = I18nManager.t("ingame.game_over");
  runtime.resultDetails.replaceChildren();
  runtime.resultDetails.hidden = true;
  runtime.winnerHeading.textContent =
    winner === "draw"
      ? I18nManager.t("ingame.draw")
      : gameMode === "online"
      ? localSide === null
        ? I18nManager.t("ingame.game_over")
        : winner === localSide
          ? I18nManager.t("ingame.victory")
          : I18nManager.t("ingame.defeat")
      : gameMode === "stage" || gameMode === "weekly"
      ? winner === "white"
        ? I18nManager.t("ingame.stage_clear", { stage: stageNumber })
        : I18nManager.t("ingame.defeat")
      : winner === "white"
        ? I18nManager.t("ingame.white_win")
        : I18nManager.t("ingame.black_win");
  const showsCards =
    (gameMode === "stage" || gameMode === "weekly") &&
    winner === "white" &&
    upgradeCards.length > 0 &&
    onCardSelected !== null;
  runtime.cardChoices.replaceChildren();
  runtime.cardChoices.hidden = !showsCards;
  const commonScope = upgradeCards.every(card => card.category === 'general');
  if (gameMode === 'stage' && showsCards) {
    runtime.resultKicker.hidden = true;
    runtime.winnerHeading.textContent = soloRunText('upgradeHeading');
    const prompt = document.createElement('p');
    prompt.textContent = `${soloRunText('stageCleared', { stage: stageNumber })} · ${soloRunText('selectUpgrade')}`;
    if (commonScope) addCardLine(prompt, 'cg-card-scope', presentCard(upgradeCards[0], I18nManager.getLanguage()).scope);
    runtime.resultDetails.replaceChildren(prompt);
    runtime.resultDetails.hidden = false;
  }
  runtime.restartButton.hidden =
    showsCards || gameMode === "online" || gameMode === "weekly";
  runtime.restartButton.disabled = false;
  runtime.restartButton.textContent = I18nManager.t("ingame.restart_btn");
  runtime.menuButton.hidden =
    (showsCards && !PLATFORM.features.solo) ||
    (gameMode === "stage" && winner !== "black") ||
    (gameMode !== "stage" && gameMode !== "weekly" && gameMode !== "online" && gameMode !== "hotseat") ||
    onReturnToMenu === null;
  runtime.menuButton.disabled = false;
  runtime.menuButton.textContent = I18nManager.t("ingame.menu_btn");
  if (showsCards) {
    for (const card of upgradeCards) {
      const presented = gameMode === 'stage' ? presentCard(card, I18nManager.getLanguage(), cardPreviews[card.id]) : null;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "upgrade-card";
      const cardName = I18nManager.t(`cards.${card.id}_name`) || card.name;
      const cardDesc = card.id === 'giantPawn' && cardPreviews.giantPawn
        ? progressionText('a·c·e·g열의 폰을 제외하고 남은 폰에 크기 ×1.3 배수가 적용됩니다. 제거 수는 단계 배치에 따라 달라집니다.', 'Pawns on files a, c, e and g are removed; remaining pawns gain a ×1.3 size multiplier. The number removed depends on the stage layout.')
        : card.id === 'weight'
          ? progressionText('내 말의 질량이 증가합니다. 같은 파워의 목표 초기 발사 속도는 유지됩니다.', 'Your pieces gain mass. Initial launch speed at the same power stays the same.')
          : card.id === 'force'
            ? progressionText('같은 파워에서 목표 초기 발사 속도가 증가합니다.', 'Increases initial launch speed at the same power.')
            : I18nManager.t(`cards.${card.id}_desc`) || card.description;
      if (presented) {
        const top = document.createElement('span');
        top.className = 'cg-card-top';
        addCardLine(top, 'cg-card-icon', presented.icon);
        top.firstElementChild?.setAttribute('aria-hidden', 'true');
        top.firstElementChild?.classList.add(`cg-card-icon--${card.id}`);
        addCardLine(top, 'cg-card-copy', cardName);
        button.append(top);
        const change = presented.noEffect ? soloRunText('sameValue')
          : card.id === "giantPawn" ? presented.tradeoff : presented.bonusChange;
        if (change) addCardLine(button, 'cg-card-value', change);
        if (presented.compactEffect) {
          addCardLine(button, 'cg-card-effect cg-card-effect--full', presented.effect);
          addCardLine(button, 'cg-card-effect cg-card-effect--short', presented.compactEffect);
        } else {
          addCardLine(button, 'cg-card-effect', presented.effect);
        }
        if (!commonScope) addCardLine(button, 'cg-card-scope', presented.scope);
      } else {
        const title = document.createElement('strong');
        title.textContent = cardName;
        const description = document.createElement('span');
        description.textContent = cardDesc;
        button.append(title, description);
      }
      button.addEventListener("click", () => {
        if (runtime.restarting || runtime.onCardSelected === null) {
          return;
        }
        runtime.restarting = true;
        const presentation = runtime.presentationVersion;
        button.classList.add('cg-selected');
        for (const cardButton of runtime.cardChoices.querySelectorAll<HTMLButtonElement>(
          ".upgrade-card",
        )) {
          cardButton.disabled = true;
        }
        runtime.actionStatus.hidden = false;
        runtime.actionStatus.textContent = uiText("preparing");
        const selectCard = runtime.onCardSelected;
        void Promise.resolve().then(() => selectCard(card.id)).then(
          () => {
            if (runtime.presentationVersion !== presentation) return;
            runtime.winner = null;
            runtime.restarting = false;
            button.classList.remove('cg-selected');
            closeResultMotion(runtime.overlay);
            runtime.overlay.hidden = true;
          },
          (error: unknown) => {
            if (runtime.presentationVersion !== presentation) return;
            const fullError =
              error instanceof Error
                ? (error.stack ?? error.message)
                : String(error);
            console.error(fullError);
            runtime.restarting = false;
            for (const cardButton of runtime.cardChoices.querySelectorAll<HTMLButtonElement>(
              ".upgrade-card",
            )) {
              cardButton.disabled = false;
            }
            runtime.actionStatus.textContent = uiText("upgradeFailed");
            button.focus();
          },
        );
      });
      if (presented) {
        const wrap = document.createElement('div');
        wrap.className = 'upgrade-card-wrap';
        wrap.append(button);
        if (presented.detailTitle) {
          const details = document.createElement('details');
          details.className = 'cg-card-details';
          const summary = document.createElement('summary');
          summary.textContent = presented.detailTitle;
          const description = document.createElement('p');
          description.textContent = [
            presented.grade && I18nManager.getLanguage() === 'ko' ? presented.grade : null,
            card.id === "giantPawn" ? null : presented.tradeoff,
            presented.detail,
          ].filter(Boolean).join('\n');
          details.append(summary, description);
          details.addEventListener("toggle", () => {
            if (details.open && !runtime.restarting) {
              wrap.scrollIntoView({ block: "nearest" });
            }
          });
          wrap.append(details);
        }
        runtime.cardChoices.append(wrap);
      } else {
        runtime.cardChoices.append(button);
      }
    }
  }
  runtime.actionStatus.hidden = true;
  runtime.actionStatus.textContent = "";
  runtime.overlay.hidden = false;
  const initialFocus = gameMode === 'stage' && showsCards ? runtime.winnerHeading :
    runtime.cardChoices.querySelector<HTMLButtonElement>("button");
  (
    initialFocus ??
    (runtime.restartButton.hidden
      ? runtime.menuButton
      : runtime.restartButton)
  ).focus();
  beginResultMotion(runtime.overlay, `${gameMode}:${stageNumber}:${winner}`, runtime.winnerHeading, gameMode !== 'online' || localSide !== null);
}

/**
 * 기획 문구 그대로 패배·이탈 정산 화면 또는 10스테이지 완주 화면의 문구를 만든다.
 */
export function createStageRunResultCopy(
  stageNumber: number,
  payout: number,
  completed: boolean,
  winner: MatchWinner = completed ? "white" : "black",
  reason: "natural" | "forfeit" = "natural",
): StageRunResultCopy {
  if (!Number.isInteger(stageNumber) || stageNumber < 1) {
    throw new Error(
      `런 결과 스테이지 ${stageNumber}가 1 이상의 정수가 아닙니다.`,
    );
  }
  if (!Number.isInteger(payout) || payout < 0) {
    throw new Error(
      `런 결과 포인트 ${payout}가 0 이상의 정수가 아닙니다.`,
    );
  }
  return completed
    ? {
        kicker: null,
        heading: I18nManager.t("ingame.congrats"),
        detailLines: [
          I18nManager.t("ingame.demo_cleared_1"),
          I18nManager.t("ingame.demo_cleared_2"),
        ],
        buttonLabel: I18nManager.t("ingame.go_to_main"),
      }
    : {
        kicker: winner === "draw"
          ? I18nManager.t("ingame.stage_ended", { stage: stageNumber })
          : I18nManager.t("ingame.game_over"),
        heading: winner === "draw"
          ? I18nManager.t("ingame.draw")
          : stageResultReason(reason === "forfeit" ? "forfeit" : "loss", stageNumber),
        detailLines: [I18nManager.t("ingame.points_earned", { points: payout })],
        buttonLabel: I18nManager.t("ingame.go_to_main"),
      };
}

/**
 * 정산된 런은 새 런 시작과 메인 이동을 제공한다. 보상은 여기서 재정산하지 않는다.
 */
export function showStageRunResult(
  runtime: MatchRuntime,
  stageNumber: number,
  payout: number,
  completed: boolean,
  onReturnToMenu: () => Promise<void>,
  winner: MatchWinner = completed ? "white" : "black",
  onRestart: (() => Promise<void>) | null = null,
  reason: "natural" | "forfeit" = "natural",
): void {
  runtime.presentationVersion = (runtime.presentationVersion ?? 0) + 1;
  delete runtime.overlay.dataset.soloRunState;
  gameplay.leave("stage-run-result");
  runtime.overlay.classList.toggle('cg-progression', PLATFORM.features.solo);
  const copy = createStageRunResultCopy(
    stageNumber,
    payout,
    completed,
    winner,
    reason,
  );
  runtime.winner = winner;
  runtime.restarting = false;
  runtime.onCardSelected = null;
  runtime.onReturnToMenu = onReturnToMenu;
  if (onRestart) runtime.onRestart = onRestart;
  runtime.resultKicker.hidden = copy.kicker === null;
  runtime.resultKicker.textContent = copy.kicker ?? "";
  runtime.winnerHeading.textContent = copy.heading;
  runtime.resultDetails.replaceChildren(
    ...copy.detailLines.map((line) => {
      const paragraph = document.createElement("p");
      paragraph.textContent = line;
      return paragraph;
    }),
  );
  runtime.resultDetails.hidden = false;
  runtime.cardChoices.replaceChildren();
  runtime.cardChoices.hidden = true;
  runtime.restartButton.hidden = onRestart === null;
  runtime.restartButton.textContent = soloRunText("newRun");
  runtime.restartButton.disabled = false;
  runtime.menuButton.hidden = false;
  runtime.menuButton.disabled = false;
  runtime.menuButton.textContent = copy.buttonLabel;
  runtime.actionStatus.hidden = true;
  runtime.actionStatus.textContent = "";
  runtime.overlay.hidden = false;
  (onRestart ? runtime.restartButton : runtime.menuButton).focus();
  beginResultMotion(runtime.overlay, `stage-end:${stageNumber}:${winner}`, runtime.winnerHeading);
}

/** Solo stalemate repeats the current stage and current upgrades without a reward. */
export function showSoloDrawResult(
  runtime: MatchRuntime,
  stage: number,
  onReplay: () => Promise<void>,
  onMenu: () => Promise<void>,
): void {
  runtime.presentationVersion = (runtime.presentationVersion ?? 0) + 1;
  delete runtime.overlay.dataset.soloRunState;
  gameplay.leave("solo-draw-result");
  runtime.overlay.classList.remove("weekly-result-open");
  runtime.overlay.classList.toggle("cg-progression", PLATFORM.features.solo);
  runtime.winner = "draw";
  runtime.restarting = false;
  runtime.onRestart = onReplay;
  runtime.onReturnToMenu = onMenu;
  runtime.onCardSelected = null;
  runtime.resultKicker.hidden = false;
  runtime.resultKicker.textContent = I18nManager.t("ingame.game_over");
  runtime.winnerHeading.textContent = I18nManager.t("ingame.draw");
  const message = document.createElement("p");
  message.textContent = progressionText(
    `무승부 · 현재 강화로 스테이지 ${stage}를 다시 플레이합니다.`,
    `Draw · Replay Stage ${stage} with your current upgrades.`,
  );
  runtime.resultDetails.replaceChildren(message);
  runtime.resultDetails.hidden = false;
  runtime.cardChoices.replaceChildren();
  runtime.cardChoices.hidden = true;
  runtime.restartButton.hidden = false;
  runtime.restartButton.disabled = false;
  runtime.restartButton.textContent = progressionText(`스테이지 ${stage} 다시 플레이`, `Replay Stage ${stage}`);
  runtime.menuButton.hidden = false;
  runtime.menuButton.disabled = false;
  runtime.menuButton.textContent = I18nManager.t("ingame.menu_btn");
  runtime.actionStatus.hidden = true;
  runtime.actionStatus.textContent = "";
  runtime.overlay.hidden = false;
  runtime.restartButton.focus();
  beginResultMotion(runtime.overlay, `solo-draw:${stage}`, runtime.winnerHeading);
}

/**
 * 심판 없는 연결 단절은 승패를 만들지 않고 메뉴로만 이동 가능한 종료 화면으로 표시한다.
 */
export function showDisconnectedMatchEnd(
  runtime: MatchRuntime,
  onReturnToMenu: () => Promise<void>,
): void {
  runtime.presentationVersion = (runtime.presentationVersion ?? 0) + 1;
  delete runtime.overlay.dataset.soloRunState;
  closeResultMotion(runtime.overlay);
  runtime.overlay.classList.remove('cg-progression');
  runtime.winner = null;
  runtime.restarting = false;
  runtime.onCardSelected = null;
  runtime.onReturnToMenu = onReturnToMenu;
  runtime.resultKicker.hidden = false;
  runtime.resultKicker.textContent = I18nManager.t("ingame.game_over");
  runtime.winnerHeading.textContent =
    I18nManager.t("ingame.disconnected_title");
  runtime.resultDetails.replaceChildren();
  runtime.resultDetails.hidden = true;
  runtime.cardChoices.replaceChildren();
  runtime.cardChoices.hidden = true;
  runtime.restartButton.hidden = true;
  runtime.restartButton.disabled = false;
  runtime.menuButton.hidden = false;
  runtime.menuButton.disabled = false;
  runtime.menuButton.textContent = I18nManager.t("ingame.menu_btn");
  runtime.actionStatus.hidden = true;
  runtime.actionStatus.textContent = "";
  runtime.overlay.hidden = false;
  runtime.menuButton.focus();
}

/**
 * 메뉴 복귀 뒤 이전 결과 화면이 다음 대전 위에 다시 나타나지 않도록 상태와 DOM을 닫는다.
 */
export function hideMatchResult(runtime: MatchRuntime): void {
  runtime.presentationVersion = (runtime.presentationVersion ?? 0) + 1;
  delete runtime.overlay.dataset.soloRunState;
  closeResultMotion(runtime.overlay);
  runtime.overlay.classList.remove('cg-progression');
  runtime.overlay.classList.remove("weekly-result-open");
  runtime.overlay.hidden = true;
  runtime.winner = null;
  runtime.restarting = false;
  runtime.onCardSelected = null;
  runtime.onReturnToMenu = null;
  runtime.resultKicker.hidden = false;
  runtime.resultKicker.textContent = I18nManager.t("ingame.game_over");
  runtime.resultDetails.replaceChildren();
  runtime.resultDetails.hidden = true;
  runtime.cardChoices.replaceChildren();
  runtime.cardChoices.hidden = true;
}
