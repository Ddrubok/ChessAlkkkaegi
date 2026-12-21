import { progressStorage } from "./progress-storage";
import { PLATFORM } from "./platform";
import { soloCopy, writeSoloIntro } from "./crazygames-solo";
import { soloRunText } from "./solo-run-copy";
import { gameplay } from "./poki-sdk";
/**
 * 기초: 장외 → 방향 조절 → 미니 대전. 심화: 기존 5단계 기물 특성 연습.
 */

import type { PieceInstance } from "./layout";
import type { MetaRuntime } from "./meta";
import { saveMetaState } from "./meta";
import { I18nManager } from "./i18n";
import { marketingRuntime } from "./marketing-runtime";
import { getRuntimeText } from "./runtime-text";
import { Vector3 } from "three";
import { computeEffectiveMaxDragPixels, type InputRuntime } from "./input";
import { adjustClassicMousePower, aimPowerPercent, getMousePowerDistance, MOUSE_POWER_EXPONENT, pullDistanceForPower } from "./power-controls";
import { getSupabaseClient } from "./supabase-client";
import { cancelItchAuth, startItchAuth } from "./itch-auth";
import { feedbackCopy } from "./feedback-copy";
import { isCoarsePointerEnvironment } from "./input-capability";

export type TutorialType = "basic" | "advanced";
type TutorialDestination = "stage" | "power" | "opening";
type OpeningOutcome = "pawnStayed" | "bothFell";
const OPENING_POWER = 0.17;

const FIRST_SHOT_TARGET_COPY: Record<typeof I18nManager.currentLang, { instruction: string; scale: string }> = {
  ko: { instruction: "당긴 뒤 20% 근처로 줄여서 놓아 보세요.", scale: "목표 20% · 15–25%" },
  en: { instruction: "Pull back, ease down to about 20%, then release.", scale: "Target 20% · 15–25%" },
  ja: { instruction: "一度引いてから20%前後まで戻し、離しましょう。", scale: "目標 20% · 15–25%" },
  "zh-CN": { instruction: "先往后拉，再回到约20%时松开。", scale: "目标 20% · 15–25%" },
  de: { instruction: "Ziehe zurück, gehe auf etwa 20 % und lass los.", scale: "Ziel 20 % · 15–25 %" },
  fr: { instruction: "Tirez, revenez vers 20 %, puis relâchez.", scale: "Cible 20 % · 15–25 %" },
  es: { instruction: "Tira, vuelve a cerca del 20 % y suelta.", scale: "Objetivo 20 % · 15–25 %" },
  ru: { instruction: "Оттяните, ослабьте до 20 % и отпустите.", scale: "Цель 20 % · 15–25 %" },
  "pt-BR": { instruction: "Puxe, volte para cerca de 20% e solte.", scale: "Meta 20% · 15–25%" },
};

export function hasFirstShotPracticeTarget(
  platform: string, type: TutorialType, step: number, powerPractice: boolean, search: string, quickIntro = false,
): boolean {
  const target = new URLSearchParams(search).get("practiceTarget");
  return platform === "crazygames" && type === "basic" && step === 1 && !powerPractice &&
    (quickIntro ? target === "on" : target !== "off");
}

export function getTutorialInputMode(step: number, type: TutorialType): "classic" | "billiards" {
  return type === "advanced" && step >= 3 ? "billiards" : "classic";
}

export interface TutorialStepInfo {
  step: number;
  title: string;
  mission: string;
  guide: string;
  successMessage: string;
}

export function getTutorialStepInfo(
  step: number,
  type: TutorialType = "basic",
): TutorialStepInfo {
  const prefix = type === "advanced" ? "tutorial.adv_step" : "tutorial.step";
  const s = Math.max(1, Math.min(type === "basic" ? 3 : 5, step));
  return {
    step: s,
    title: I18nManager.t(`${prefix}${s}_title`),
    mission: PLATFORM.features.solo && type === "basic" && s === 3 ? soloCopy().goal : I18nManager.t(`${prefix}${s}_mission`),
    guide: PLATFORM.features.solo && type === "basic" && s === 3 ? soloCopy().pull : I18nManager.t(`${prefix}${s}_guide`),
    successMessage: I18nManager.t(`${prefix}${s}_success`),
  };
}

export class TutorialManager {
  public currentStep: number = 1;
  public tutorialType: TutorialType = "basic";
  public isActive: boolean = false;
  public isTransitioning = false;
  public quickIntro = false;
  public powerPractice = false;
  private practicePower: number | null = null;
  private lastFailedPracticePercent: number | "<1" | null = null;
  private practiceModalCleanup: (() => void) | null = null;
  private showItchSignIn = false;
  private itchAuthBusy = false;
  private itchAuthStarted = false;
  private itchAuthStatus = "";
  private generation = 0;
  public get sessionToken(): number { return this.generation; }
  private completionModal: HTMLElement | null = null;
  private rewardRequest = 0;
  private overlayElement: HTMLElement | null = null;
  private practiceMeter: HTMLElement | null = null;
  private gestureElement: SVGSVGElement | null = null;
  private nextControl: HTMLElement | null = null;
  private kingSwapped = false;
  private lastShotPieceType: PieceInstance["type"] | null = null;
  private readonly guidePoint = new Vector3();
  private coachResizeObserver: ResizeObserver | null = null;
  private onStepCompletedCallback: ((nextStep: number) => Promise<void>) | null = null;
  private onTutorialFinishedCallback: ((destination?: TutorialDestination) => Promise<void>) | null = null;
  private metaRuntime: MetaRuntime | null = null;

  /**
   * 튜토리얼 런타임 초기화
   */
  public init(
    metaRuntime: MetaRuntime,
    onStepCompleted: (nextStep: number) => Promise<void>,
    onTutorialFinished: (destination?: TutorialDestination) => Promise<void>,
  ): void {
    this.metaRuntime = metaRuntime;
    this.onStepCompletedCallback = onStepCompleted;
    this.onTutorialFinishedCallback = onTutorialFinished;
  }

  /**
   * 튜토리얼 모드 시작 (1단계부터)
   */
  public start(
    startStep: number = 1,
    tutorialType: TutorialType = "basic",
    quickIntro = false,
    powerPractice = false,
  ): void {
    this.stop();
    this.isActive = true;
    this.tutorialType = tutorialType;
    this.powerPractice = powerPractice;
    this.practicePower = null;
    this.lastFailedPracticePercent = null;
    this.quickIntro = quickIntro && !powerPractice && tutorialType === "basic" && startStep === 1;
    this.showItchSignIn = PLATFORM.id === "itch" && this.quickIntro && progressStorage.owner === null;
    this.currentStep = Math.max(1, Math.min(this.stepCount, startStep));
    if (!powerPractice && tutorialType === "basic" && progressStorage.getItem("has_completed_tutorial") === null) {
      progressStorage.setItem("has_completed_tutorial", "started");
    }
    document.body.dataset.tutorial = tutorialType;
    if (this.quickIntro) document.body.dataset.openingFlick = "true";
    if (PLATFORM.id === "crazygames" && this.quickIntro) {
      document.body.dataset.cgGuestQuickIntro = String(progressStorage.owner === null);
    }
    this.renderCoachOverlay();
    if (!powerPractice) marketingRuntime.tutorial("tutorial_start", this.quickIntro ? "quick" : tutorialType);
  }

  public get stepCount(): number { return this.tutorialType === "basic" ? 3 : 5; }
  public get isMatchStep(): boolean { return this.isActive && !this.powerPractice && this.currentStep === this.stepCount; }

  public recordPracticeShot(power: number, pieceType?: PieceInstance["type"]): void {
    if (this.isActive && !this.isTransitioning) this.lastShotPieceType = pieceType ?? null;
    if ((this.powerPractice || this.quickIntro) && this.isActive && !this.isTransitioning) this.practicePower = power;
  }

  /**
   * 튜토리얼 모드 종료 및 UI 제거
   */
  public stop(): void {
    if (PLATFORM.id === "itch" && this.itchAuthStarted) void cancelItchAuth();
    this.itchAuthStarted = false;
    this.itchAuthBusy = false;
    this.itchAuthStatus = "";
    this.showItchSignIn = false;
    this.generation += 1;
    this.isTransitioning = false;
    this.isActive = false;
    this.quickIntro = false;
    this.powerPractice = false;
    this.practicePower = null;
    this.lastFailedPracticePercent = null;
    this.practiceModalCleanup?.(); this.practiceModalCleanup = null;
    this.kingSwapped = false;
    this.lastShotPieceType = null;
    this.gestureElement?.remove();
    this.gestureElement = null;
    this.nextControl?.classList.remove("tutorial-next-control");
    this.nextControl = null;
    delete document.body.dataset.tutorial;
    delete document.body.dataset.openingFlick;
    delete document.body.dataset.cgGuestQuickIntro;
    delete document.body.dataset.firstShotPracticeTarget;
    this.coachResizeObserver?.disconnect();
    this.coachResizeObserver = null;
    document.body.style.removeProperty("--tutorial-coach-height");
    this.completionModal?.remove();
    this.completionModal = null;
    this.practiceMeter?.remove();
    this.practiceMeter = null;
    if (this.overlayElement) {
      this.overlayElement.remove();
      this.overlayElement = null;
    }
  }

  /**
   * 단계별 기물 배치 생성
   */
  public getStepPieces(
    step: number,
    type: TutorialType = this.tutorialType,
  ): PieceInstance[] {
    if (this.powerPractice) return [
      { id: "white-pawn-d4", type: "Pawn", side: "white", startingSquare: { file: "d", rank: 4 } },
      { id: "black-pawn-h8", type: "Pawn", side: "black", startingSquare: { file: "h", rank: 8 } },
    ];
    if (type === "basic") {
      // Real starting-square spawns, with the first target close to the edge.
      if (step === 1) return [
        { id: "white-pawn-d6", type: "Pawn", side: "white", startingSquare: { file: "d", rank: 6 } },
        { id: "black-pawn-d8", type: "Pawn", side: "black", startingSquare: { file: "d", rank: 8 } },
      ];
      if (step === 2) return [
        { id: "white-pawn-c5", type: "Pawn", side: "white", startingSquare: { file: "c", rank: 5 } },
        { id: "black-pawn-f8", type: "Pawn", side: "black", startingSquare: { file: "f", rank: 8 } },
      ];
      return [
        { id: "white-pawn-c2", type: "Pawn", side: "white", startingSquare: { file: "c", rank: 2 } },
        { id: "white-rook-d3", type: "Rook", side: "white", startingSquare: { file: "d", rank: 3 } },
        { id: "white-king-e1", type: "King", side: "white", startingSquare: { file: "e", rank: 1 } },
        { id: "black-pawn-c7", type: "Pawn", side: "black", startingSquare: { file: "c", rank: 7 } },
        { id: "black-pawn-f7", type: "Pawn", side: "black", startingSquare: { file: "f", rank: 7 } },
        { id: "black-king-d8", type: "King", side: "black", startingSquare: { file: "d", rank: 8 } },
      ];
    }

    // type === "advanced"
    switch (step) {
      case 1:
        // Step 1: 폰(Pawn) 슬링샷 기본 발사와 전진/승급
        return [
          {
            id: "white-pawn-d2",
            type: "Pawn",
            side: "white",
            startingSquare: { file: "d", rank: 2 },
          },
          {
            id: "black-pawn-d6",
            type: "Pawn",
            side: "black",
            startingSquare: { file: "d", rank: 6 },
          },
        ];

      case 2:
        // Step 2: 나이트(Knight) 65도 포물선 도약 기믹 (앞 폰을 뛰어넘어 적 타격)
        return [
          {
            id: "white-knight-d2",
            type: "Knight",
            side: "white",
            startingSquare: { file: "d", rank: 2 },
          },
          {
            id: "white-pawn-d4",
            type: "Pawn",
            side: "white",
            startingSquare: { file: "d", rank: 4 },
          },
          {
            id: "black-pawn-d7",
            type: "Pawn",
            side: "black",
            startingSquare: { file: "d", rank: 7 },
          },
        ];

      case 3:
        // Step 3: 비숍(Bishop) 스핀 쿠션 마스터 기믹 (타점 설정 후 스핀 타격)
        return [
          {
            id: "white-bishop-d2",
            type: "Bishop",
            side: "white",
            startingSquare: { file: "d", rank: 2 },
          },
          {
            id: "black-pawn-d6",
            type: "Pawn",
            side: "black",
            startingSquare: { file: "d", rank: 6 },
          },
        ];

      case 4:
        // Step 4: 킹(King)의 특수 생존기: 스왑과 철벽 방어 (전방 폰과 스왑 후 적 장외)
        return [
          {
            id: "white-king-d2",
            type: "King",
            side: "white",
            startingSquare: { file: "d", rank: 2 },
          },
          {
            id: "white-pawn-f6",
            type: "Pawn",
            side: "white",
            startingSquare: { file: "f", rank: 6 },
          },
          {
            id: "black-pawn-f8",
            type: "Pawn",
            side: "black",
            startingSquare: { file: "f", rank: 8 },
          },
        ];

      case 5:
      default:
        // Step 5: 기믹 총동원 실전 미니 대전
        return [
          {
            id: "white-pawn-d2",
            type: "Pawn",
            side: "white",
            startingSquare: { file: "d", rank: 2 },
          },
          {
            id: "white-knight-b1",
            type: "Knight",
            side: "white",
            startingSquare: { file: "b", rank: 1 },
          },
          {
            id: "white-bishop-f1",
            type: "Bishop",
            side: "white",
            startingSquare: { file: "f", rank: 1 },
          },
          {
            id: "white-queen-d1",
            type: "Queen",
            side: "white",
            startingSquare: { file: "d", rank: 1 },
          },
          {
            id: "white-king-e1",
            type: "King",
            side: "white",
            startingSquare: { file: "e", rank: 1 },
          },
          {
            id: "black-pawn-d7",
            type: "Pawn",
            side: "black",
            startingSquare: { file: "d", rank: 7 },
          },
          {
            id: "black-knight-b8",
            type: "Knight",
            side: "black",
            startingSquare: { file: "b", rank: 8 },
          },
          {
            id: "black-king-e8",
            type: "King",
            side: "black",
            startingSquare: { file: "e", rank: 8 },
          },
        ];
    }
  }

  /**
   * 턴 종료 시 물리 판정을 바탕으로 스텝 클리어 여부 검사
   */
  public checkStepClear(
    remainingBlackPieceCount: number,
    remainingBlackPieces: Array<{ type: string }>,
    hadWhiteHitBlack: boolean,
    hasCustomStrikePoint: boolean = false,
  ): { cleared: boolean; hint?: string } {
    if (!this.isActive) return { cleared: false };
    if (this.powerPractice) {
      if (this.practicePower === null) return { cleared: false, hint: feedbackCopy().practiceGuide };
      const percent = aimPowerPercent(this.practicePower);
      if (typeof percent === "number" && percent >= 30 && percent <= 50) return { cleared: true };
      this.lastFailedPracticePercent = percent;
      return { cleared: false, hint: feedbackCopy().practiceMiss(percent) };
    }

    if (this.tutorialType === "basic") {
      if (this.quickIntro && remainingBlackPieceCount > 0) {
        const copy = feedbackCopy();
        return { cleared: false, hint: hadWhiteHitBlack ? copy.pawnStillOn : copy.missedPawn };
      }
      return { cleared: this.currentStep < 3 || PLATFORM.features.solo
        ? remainingBlackPieceCount === 0
        : !remainingBlackPieces.some(p => p.type === "King") };
    }

    switch (this.currentStep) {
      case 1:
        return { cleared: hadWhiteHitBlack || remainingBlackPieceCount === 0 };

      case 2:
        if (this.lastShotPieceType !== "Knight") {
          return { cleared: false, hint: I18nManager.t("tutorial.adv_step2_mission") };
        }
        return { cleared: hadWhiteHitBlack || remainingBlackPieceCount === 0 };

      case 3:
        if (!hasCustomStrikePoint) {
          const hintKey =
            this.tutorialType === "advanced"
              ? "tutorial.adv_step3_hint"
              : "tutorial.step3_hint";
          return {
            cleared: false,
            hint: I18nManager.t(hintKey),
          };
        }
        return { cleared: hadWhiteHitBlack || remainingBlackPieceCount === 0 };

      case 4:
        if (!this.kingSwapped) {
          return { cleared: false, hint: I18nManager.t("tutorial.adv_step4_mission") };
        }
        return { cleared: remainingBlackPieceCount === 0 };

      case 5:
        return { cleared: !remainingBlackPieces.some((p) => p.type === "King") };

      default:
        return { cleared: false };
    }
  }

  /**
   * 현재 단계 완료 처리 및 다음 단계 전환 / 최종 완료 연출
   */
  public async handleStepSuccess(ownPawnOnBoard?: boolean): Promise<void> {
    if (!this.isActive || this.isTransitioning) return;
    this.isTransitioning = true;
    const generation = this.generation;
    if (this.powerPractice) {
      this.showPracticeChoice(true);
      return;
    }
    const stepInfo = getTutorialStepInfo(this.currentStep, this.tutorialType);

    const openingOutcome = this.quickIntro && ownPawnOnBoard !== undefined
      ? ownPawnOnBoard ? "pawnStayed" : "bothFell"
      : undefined;
    this.updateCoachMessage(openingOutcome ? feedbackCopy()[openingOutcome] : stepInfo.successMessage, true);

    await new Promise((r) => setTimeout(r, 1200));
    if (!this.isActive || this.generation !== generation) return;

    if (this.quickIntro) {
      // One real knockout is the quick introduction, not the full three-step
      // basic tutorial. Its existing 100P reward remains attached to that course.
      if (PLATFORM.features.solo) writeSoloIntro(progressStorage.owner, "complete");
      marketingRuntime.tutorial("tutorial_complete", "quick");
      this.showPracticeChoice(false, openingOutcome);
      return;
    }

    if (this.currentStep < this.stepCount) {
      const nextStep = this.currentStep + 1;
      this.currentStep = nextStep;
      this.renderCoachOverlay();
      if (this.onStepCompletedCallback) {
        await this.onStepCompletedCallback(nextStep);
      }
      if (this.generation === generation) this.isTransitioning = false;
    } else {
      this.completeTutorial();
    }
  }

  public async retryStep(hint?: string): Promise<void> {
    if (!this.isActive || this.isTransitioning) return;
    this.isTransitioning = true;
    const generation = this.generation;
    await new Promise(r => setTimeout(r, 1200));
    if (!this.isActive || this.generation !== generation) return;
    this.kingSwapped = false;
    this.lastShotPieceType = null;
    this.practicePower = null;
    await this.onStepCompletedCallback?.(this.currentStep);
    if (this.generation === generation) {
      this.isTransitioning = false;
      this.renderCoachOverlay();
      if (hint && (this.quickIntro || this.tutorialType === "advanced")) this.showFailureHint(hint);
    }
  }

  /**
   * 실패 시 힌트 메시지 표시
   */
  public showFailureHint(hint: string): void {
    if (!this.overlayElement) return;
    const guideEl = this.overlayElement.querySelector<HTMLElement>(".tutorial-guide-text");
    if (guideEl) {
      guideEl.style.color = "#f87171";
      guideEl.textContent = hint;
    }
  }

  /**
   * 튜토리얼 최종 완료 및 100P 보상 지급
   */
  public completeTutorial(): void {
    if (!this.isActive) return;
    if (this.powerPractice) { this.showPracticeChoice(true); return; }
    marketingRuntime.tutorial("tutorial_complete", this.tutorialType);
    const type = this.tutorialType;
    // A fresh profile has only in-memory defaults. Seed it once, never on a retry.
    if (this.metaRuntime && progressStorage.getItem("chessAlkkagi.meta.points") === null &&
      progressStorage.getItem("chessAlkkagi.meta.upgrades") === null) {
      saveMetaState(this.metaRuntime);
    }
    this.showCompletionModal();
    void this.settleCompletionReward(type);
  }

  private async settleCompletionReward(type: TutorialType): Promise<void> {
    const modal = this.completionModal;
    const runtime = this.metaRuntime;
    if (!modal || !runtime) return;
    const request = ++this.rewardRequest;
    const owner = progressStorage.owner;
    let status = modal.querySelector<HTMLElement>(".tutorial-reward-status");
    if (!status) {
      status = document.createElement("p");
      status.className = "tutorial-reward-status";
      status.setAttribute("role", "status");
      modal.querySelector(".tutorial-modal-card > p")?.after(status);
    }
    status.textContent = getRuntimeText("tutorial.reward_saving");
    modal.querySelector(".tutorial-reward-retry")?.remove();
    const result = owner
      ? await progressStorage.claimTutorialReward(type)
      : progressStorage.claimGuestTutorialReward(type);
    if (owner === progressStorage.owner && runtime === this.metaRuntime) {
      const points = progressStorage.getItem("chessAlkkagi.meta.points");
      if (points !== null) runtime.state.points = Number(points);
    }
    if (modal !== this.completionModal || request !== this.rewardRequest || owner !== progressStorage.owner) return;
    if (result !== "pending") {
      status.textContent = getRuntimeText(result === "granted" ? "tutorial.reward_granted" : "tutorial.reward_repeat");
      return;
    }
    status.textContent = getRuntimeText("tutorial.reward_pending");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "tutorial-reward-retry";
    retry.textContent = getRuntimeText("tutorial.reward_retry");
    retry.addEventListener("click", () => { retry.disabled = true; void this.settleCompletionReward(type); });
    status.after(retry);
  }

  /**
   * 상단 코치 가이드 오버레이 렌더링
   */
  public renderCoachOverlay(): void {
    if (!this.isActive) return;
    const firstShotTarget = hasFirstShotPracticeTarget(
      PLATFORM.id, this.tutorialType, this.currentStep, this.powerPractice, window.location.search, this.quickIntro,
    );
    if (firstShotTarget) document.body.dataset.firstShotPracticeTarget = "true";
    else delete document.body.dataset.firstShotPracticeTarget;
    if (!this.overlayElement) {
      this.overlayElement = document.createElement("div");
      this.overlayElement.className = "tutorial-coach-overlay";
      document.body.appendChild(this.overlayElement);
      this.coachResizeObserver = new ResizeObserver(() => {
        if (this.overlayElement) document.body.style.setProperty(
          "--tutorial-coach-height", `${this.overlayElement.offsetHeight}px`,
        );
      });
      this.coachResizeObserver.observe(this.overlayElement);
    }

    const stepInfo = getTutorialStepInfo(this.currentStep, this.tutorialType);
    const practice = this.powerPractice ? feedbackCopy() : null;
    const rawBadge =
      this.tutorialType === "advanced"
        ? I18nManager.t("lobby.mode_tutorial_advanced")
        : I18nManager.t("lobby.mode_tutorial");
    const badgePrefix = rawBadge.replace(/\n/g, " ");
    const opening = this.quickIntro ? soloCopy() : null;
    const title = practice ? "30–50%" : stepInfo.title;
    const mission = practice?.practiceGoal ?? stepInfo.mission;
    const needsGuide = this.tutorialType === "basic" ? this.currentStep >= 3 : this.currentStep !== 4;
    const guide = this.quickIntro ? feedbackCopy().pawnRisk(firstShotTarget ? "20%" : `${OPENING_POWER * 100}%`)
      : practice?.practiceGuide ?? (needsGuide ? stepInfo.guide : "");

    this.overlayElement.innerHTML = `
      <div class="tutorial-coach-card">
        <div class="tutorial-coach-header">
          <span class="tutorial-step-badge">${practice?.practiceTitle ?? opening?.quick ?? `${badgePrefix} ${this.currentStep}/${this.stepCount}`}</span>
          ${this.quickIntro ? "" : `<strong class="tutorial-step-title">${title}</strong>`}
          <button type="button" class="tutorial-skip-button">${practice?.practiceExit ?? opening?.skip ?? I18nManager.t("tutorial.skip_btn")}</button>
        </div>
        <div class="tutorial-mission-text">${mission}</div>
        <div class="tutorial-guide-text">${guide}</div>
        ${firstShotTarget ? `<div class="tutorial-first-shot-target">${FIRST_SHOT_TARGET_COPY[I18nManager.currentLang].instruction}</div>` : ""}
        ${practice ? `<div class="tutorial-practice-meter" role="status" aria-live="off"><div class="tutorial-practice-values"><span class="tutorial-practice-target">30–50%</span><span class="tutorial-practice-current" hidden></span><span class="tutorial-practice-last" hidden></span></div><div class="tutorial-practice-track"><span class="tutorial-practice-band"></span><span class="tutorial-practice-last-mark" hidden></span><span class="tutorial-practice-current-mark" hidden></span></div></div>` : ""}
        ${this.showItchSignIn ? `<div class="tutorial-itch-auth"><button type="button" class="tutorial-itch-sign-in">Sign in with itch.io</button><button type="button" class="tutorial-itch-cancel"${this.itchAuthBusy ? "" : " hidden"}>Cancel sign-in</button><p class="tutorial-itch-status" role="status" aria-live="polite"></p></div>` : ""}
      </div>
    `;
    this.practiceMeter?.remove();
    this.practiceMeter = this.overlayElement.querySelector<HTMLElement>(".tutorial-practice-meter");
    if (this.practiceMeter) (document.getElementById("app") ?? document.body).append(this.practiceMeter);
    this.updateItchAuthControls();
    this.overlayElement.querySelector<HTMLButtonElement>(".tutorial-itch-sign-in")?.addEventListener("click", () => {
      if (PLATFORM.id !== "itch") return;
      const client = getSupabaseClient();
      if (!client) { this.setItchAuthStatus(I18nManager.t("lobby.supabase_not_configured"), false); return; }
      this.itchAuthStarted = true;
      const generation = this.generation;
      startItchAuth(client, false, (message, busy) => {
        if (this.generation === generation && this.isActive) this.setItchAuthStatus(message, busy);
      });
    });
    this.overlayElement.querySelector<HTMLButtonElement>(".tutorial-itch-cancel")?.addEventListener("click", async () => {
      if (PLATFORM.id !== "itch") return;
      if (!await cancelItchAuth()) return;
      this.itchAuthStarted = false;
      this.setItchAuthStatus("Itch.io sign-in cancelled.", false);
    });
    this.overlayElement.querySelector<HTMLButtonElement>(".tutorial-skip-button")?.addEventListener("click", async (event) => {
      if (!this.isActive) return;
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      if (PLATFORM.id === "itch" && this.itchAuthStarted && !await cancelItchAuth()) { button.disabled = false; return; }
      this.itchAuthStarted = false;
      const quick = this.quickIntro;
      if (!this.powerPractice) marketingRuntime.tutorial("tutorial_skip", quick ? "quick" : this.tutorialType);
      if (quick && PLATFORM.features.solo) writeSoloIntro(progressStorage.owner, "skipped");
      if (!this.powerPractice && this.tutorialType === "basic" && progressStorage.getItem("has_completed_tutorial") !== "true") {
        progressStorage.setItem("has_completed_tutorial", "skipped");
      }
      this.stop();
      await this.onTutorialFinishedCallback?.(quick ? "stage" : undefined);
    });
  }

  private setItchAuthStatus(message: string, busy: boolean): void {
    this.itchAuthStatus = message;
    this.itchAuthBusy = busy;
    this.updateItchAuthControls();
  }

  private updateItchAuthControls(): void {
    if (!this.overlayElement) return;
    const signIn = this.overlayElement.querySelector<HTMLButtonElement>(".tutorial-itch-sign-in");
    const cancel = this.overlayElement.querySelector<HTMLButtonElement>(".tutorial-itch-cancel");
    const status = this.overlayElement.querySelector<HTMLElement>(".tutorial-itch-status");
    if (signIn) signIn.disabled = this.itchAuthBusy;
    if (cancel) cancel.hidden = !this.itchAuthBusy;
    if (status) status.textContent = this.itchAuthStatus;
  }

  public showKingSwapFollowup(): void {
    if (!this.isActive || this.tutorialType !== "advanced" || this.currentStep !== 4) return;
    this.kingSwapped = true;
    const mission = this.overlayElement?.querySelector(".tutorial-mission-text");
    if (mission) mission.textContent = I18nManager.t("tutorial.adv_step4_after_swap");
  }

  /** A non-interactive cue follows the real piece; input, menus and scene exits hide it. */
  public updateInputGuide(input: InputRuntime, stagePower = 0): void {
    if (!this.isActive) {
      if (stagePower) {
        this.drawGesture(input, input.aimRuntime.selectedPieceId ?? "white-pawn-d2",
          true, input.cameraTransition === null, stagePower / 100);
      } else if (this.gestureElement) {
        this.gestureElement.remove();
        this.gestureElement = null;
      }
      return;
    }
    if (this.powerPractice) this.updatePracticeMeter(input);
    if (document.body.dataset.firstShotPracticeTarget) this.updateFirstShotPracticeTarget(input);
    const canGuide = !this.isTransitioning && !input.policy.isInputBlocked() && input.cameraTransition === null;
    const idle = canGuide && input.activePointerId === null;
    const bishop = this.tutorialType === "advanced" && this.currentStep === 3;
    const king = this.tutorialType === "advanced" && this.currentStep === 4;
    const action = idle && input.aimRuntime.selectedPieceId !== null
      ? bishop ? (input.strikeMode && input.aimParametersRuntime.strikePointOverride !== null ? "launch" : !input.strikeMode && input.aimParametersRuntime.strikePointOverride === null ? "strike" : null)
      : king && !this.kingSwapped && !input.kingSwapMode ? "swap" : null : null;
    const next = action ? input.actionBar.querySelector<HTMLElement>(`[data-action="${action}"]`) : null;
    if (next !== this.nextControl) {
      this.nextControl?.classList.remove("tutorial-next-control");
      next?.classList.add("tutorial-next-control");
      this.nextControl = next;
    }
    const firstShot = this.tutorialType === "basic" && this.currentStep === 1;
    const knockoutOpening = firstShot && this.quickIntro;
    const showPull = firstShot || (king && this.kingSwapped && input.mode === "billiards" && input.aimRuntime.selectedPieceId !== null && !input.strikeMode);
    const pieceId = firstShot ? this.powerPractice ? "white-pawn-d4" : "white-pawn-d6" : bishop && input.aimRuntime.selectedPieceId === null ? "white-bishop-d2" : king && !this.kingSwapped ? (input.kingSwapMode ? "white-pawn-f6" : input.aimRuntime.selectedPieceId === null ? "white-king-d2" : null) : null;
    this.drawGesture(input, pieceId, showPull, canGuide,
      knockoutOpening ? (document.body.dataset.firstShotPracticeTarget ? 0.2 : OPENING_POWER) : 0);
  }

  private drawGesture(input: InputRuntime, pieceId: string | null, showPull: boolean, canGuide: boolean, targetPower: number): void {
    const idle = canGuide && input.activePointerId === null;
    const mesh = pieceId ? input.sceneRuntime.pieceMeshes.get(pieceId) : showPull ? input.aimParametersRuntime.redDot : undefined;
    const heldFirstPawn = targetPower > 0 && canGuide && input.state === "aiming" &&
      input.gesture?.source === "classic-canvas" && input.gesture.candidatePieceId === pieceId;
    if ((!idle && !heldFirstPawn) || !mesh || !mesh.visible || (pieceId && !input.policy.canSelectPiece(pieceId))) {
      if (this.gestureElement) this.gestureElement.style.display = "none";
      return;
    }
    if (!this.gestureElement) {
      this.gestureElement = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      this.gestureElement.classList.add("tutorial-gesture");
      if (targetPower) this.gestureElement.classList.add(this.isActive ? "tutorial-soft-opening" : "stage-opening-pull");
      this.gestureElement.setAttribute("aria-hidden", "true");
      this.gestureElement.innerHTML = '<circle r="16"/><path/>' + (targetPower ?
        '<circle class="tutorial-target-ring" data-target="black-pawn-d8" r="17"/><circle class="tutorial-pull-dot" r="4"/>' +
        (this.isActive ? '' : '<circle class="tutorial-target-ring" data-target="black-pawn-d6"/>') : '');
      document.body.append(this.gestureElement);
    }
    const canvas = input.sceneRuntime.renderer.domElement.getBoundingClientRect();
    mesh.getWorldPosition(this.guidePoint).project(input.sceneRuntime.camera);
    const drag = heldFirstPawn ? input.gesture : null;
    const x = drag?.startX ?? canvas.left + (this.guidePoint.x + 1) * canvas.width / 2;
    const y = drag?.startY ?? canvas.top + (1 - this.guidePoint.y) * canvas.height / 2;
    const guideDepth = this.guidePoint.z;
    for (const ring of this.gestureElement.querySelectorAll<SVGCircleElement>("[data-target]")) {
      const target = idle ? input.sceneRuntime.pieceMeshes.get(ring.dataset.target!) : undefined;
      ring.style.display = target?.visible ? "block" : "none";
      if (target?.visible) {
        target.getWorldPosition(this.guidePoint).project(input.sceneRuntime.camera);
        ring.setAttribute("cx", String(canvas.left + (this.guidePoint.x + 1) * canvas.width / 2));
        ring.setAttribute("cy", String(canvas.top + (1 - this.guidePoint.y) * canvas.height / 2));
        if (!this.isActive) ring.setAttribute("r", String(Math.min(canvas.width, canvas.height) * .024));
      }
    }
    const isTouch = drag ? drag.pointerType === "touch" : isCoarsePointerEnvironment();
    const guideDistance = drag?.maxDragPixels ?? computeEffectiveMaxDragPixels(
      { pointerType: isTouch ? "touch" : "mouse" }, canvas.height, canvas.width,
    );
    let guidePower = targetPower || 0.4;
    if (targetPower && !isTouch) {
      // Invert both linear segments of the long mouse presets around the 36% bend.
      const bend = adjustClassicMousePower(0.36, getMousePowerDistance(), guideDistance);
      guidePower = targetPower <= bend ? 0.1 + (targetPower - 0.1) * 0.26 / (bend - 0.1)
        : 0.36 + (targetPower - bend) * 0.12 / (0.48 - bend);
    }
    const pullDistance = pullDistanceForPower(guidePower, guideDistance, isTouch ? 1 : MOUSE_POWER_EXPONENT);
    const end = Math.min(y + pullDistance, canvas.bottom - 12);
    this.gestureElement.style.display = guideDepth < -1 || guideDepth > 1 ? "none" : "block";
    const circle = this.gestureElement.querySelector("circle")!;
    circle.setAttribute("cx", String(x)); circle.setAttribute("cy", String(drag ? end : y));
    const pullLength = Math.max(0, end - y);
    const dot = this.gestureElement.querySelector(".tutorial-pull-dot");
    if (dot) {
      dot.setAttribute("visibility", drag ? "hidden" : "visible");
      dot.setAttribute("cx", String(x));
      dot.setAttribute("cy", String(y));
      this.gestureElement.style.setProperty("--tutorial-pull", `${pullLength}px`);
    }
    const radius = Math.min(16, pullLength / 4);
    const arrow = Math.min(7, pullLength / 4);
    circle.setAttribute("r", String(drag ? 6 : showPull ? radius : 16));
    this.gestureElement.querySelector("path")!.setAttribute("d", showPull && !drag && pullLength > 4 ? `M ${x} ${y + radius + 1} V ${end} m ${-arrow} ${-arrow} l ${arrow} ${arrow} l ${arrow} ${-arrow}` : "");
  }

  private updateFirstShotPracticeTarget(input: InputRuntime): void {
    const readout = input.aimRuntime.powerReadout;
    const power = input.aimRuntime.activeAim?.normalizedPower ?? 0;
    const percent = Math.round(power * 100);
    readout.dataset.practiceTarget = FIRST_SHOT_TARGET_COPY[I18nManager.currentLang].scale;
    readout.dataset.practiceInRange = String(percent >= 15 && percent <= 25);
    readout.style.setProperty("--practice-power-position", `${Math.min(100, Math.max(0, percent))}%`);
  }

  private updatePracticeMeter(input: InputRuntime): void {
    const meter = this.practiceMeter;
    if (!meter) return;
    const aim = input.aimRuntime.activeAim;
    const current = aim && (input.state === "aiming" || input.state === "charging") && input.activePointerId !== null
      ? aimPowerPercent(aim.normalizedPower) : null;
    const last = this.lastFailedPracticePercent;
    const state = `${current}/${last}/${I18nManager.currentLang}`;
    if (meter.dataset.reading === state) return;
    meter.dataset.reading = state;
    const currentText = meter.querySelector<HTMLElement>(".tutorial-practice-current");
    const currentMark = meter.querySelector<HTMLElement>(".tutorial-practice-current-mark");
    const lastText = meter.querySelector<HTMLElement>(".tutorial-practice-last");
    const lastMark = meter.querySelector<HTMLElement>(".tutorial-practice-last-mark");
    if (currentText && currentMark) {
      currentText.hidden = current === null;
      currentMark.hidden = current === null;
      if (current !== null) {
        currentText.textContent = `${current}%`;
        currentMark.style.left = `${current === "<1" ? 0 : Math.min(100, Math.max(0, current))}%`;
      }
    }
    if (lastText && lastMark) {
      lastText.hidden = last === null;
      lastMark.hidden = last === null;
      if (last !== null) {
        lastText.textContent = `${soloRunText("yourLastShot")} · ${last}%`;
        lastMark.style.left = `${last === "<1" ? 0 : Math.min(100, Math.max(0, last))}%`;
      }
    }
  }

  /**
   * 코치 말풍선 문구 갱신
   */
  private updateCoachMessage(message: string, isSuccess = false): void {
    if (!this.overlayElement) return;
    const missionEl = this.overlayElement.querySelector<HTMLElement>(".tutorial-mission-text");
    const guideEl = this.overlayElement.querySelector<HTMLElement>(".tutorial-guide-text");

    if (missionEl && isSuccess) {
      missionEl.style.color = "#4ade80";
      missionEl.textContent = message;
    }
    if (guideEl && isSuccess) {
      guideEl.style.color = "#93c5fd";
      guideEl.textContent = "";
    }
  }

  /** Optional, reward-free practice never completes or pays for a tutorial course. */
  private showPracticeChoice(practiceComplete: boolean, openingOutcome?: OpeningOutcome): void {
    const shot = this.practicePower;
    this.stop();
    gameplay.leave("power-practice-choice");
    const copy = feedbackCopy();
    const modal = document.createElement("div");
    modal.className = "tutorial-modal-overlay feedback-practice-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "feedback-practice-heading");
    const card = document.createElement("div"); card.className = "tutorial-modal-card";
    const heading = document.createElement("h2"); heading.id = "feedback-practice-heading";
    heading.textContent = openingOutcome ? copy[openingOutcome] : practiceComplete ? copy.practiceSuccess : copy.firstSuccess;
    const description = document.createElement("p");
    description.textContent = openingOutcome === "bothFell" ? copy.tryGentler :
      openingOutcome === "pawnStayed" ? (PLATFORM.features.solo ? copy.openingNext : soloCopy().goal) : practiceComplete ? copy.practiceNoReward : copy.firstNext;
    const actions = document.createElement("div"); actions.className = "feedback-practice-actions";
    const status = document.createElement("p"); status.setAttribute("role", "status");
    const addAction = (label: string, destination: TutorialDestination | undefined, id: string) => {
      const button = document.createElement("button"); button.textContent = label; button.id = id;
      button.onclick = async () => {
        if (button.disabled) return;
        const buttons = Array.from(actions.querySelectorAll("button"));
        buttons.forEach(item => item.disabled = true);
        try {
          await this.onTutorialFinishedCallback?.(destination);
          modal.remove();
        } catch {
          if (modal.isConnected) {
            status.textContent = I18nManager.t("common.retry");
            buttons.forEach(item => item.disabled = false);
          }
        }
      };
      actions.append(button); return button;
    };
    if (openingOutcome === "bothFell") {
      if (shot !== null && shot > OPENING_POWER) {
        description.append(document.createElement("br"), `${Math.round(shot * 100)}% → ${OPENING_POWER * 100}%`);
      }
      addAction(copy.retryOpening, "opening", "feedback-retry-opening");
    }
    if (!practiceComplete) addAction(copy.startStage, "stage", "feedback-start-stage");
    if (openingOutcome !== "bothFell") {
      addAction(practiceComplete ? copy.practiceRetry : copy.practice, "power", "feedback-practice-again");
    }
    const exit = addAction(copy.menu, undefined, "feedback-practice-menu");
    card.append(heading, description, actions, status); modal.append(card);
    this.completionModal = modal; document.body.append(modal);
    const keyboard = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); exit.click(); }
      if (event.key === "Tab") {
        const buttons = Array.from(actions.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus(); }
        else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
      }
    };
    modal.addEventListener("keydown", keyboard);
    this.practiceModalCleanup = () => modal.removeEventListener("keydown", keyboard);
    actions.querySelector<HTMLButtonElement>("button")?.focus();
  }

  /**
   * 튜토리얼 최종 완료 축하 팝업 모달
   */
  private showCompletionModal(): void {
    gameplay.leave("tutorial-complete");
    this.stop();

    const modal = document.createElement("div");
    modal.className = "tutorial-modal-overlay";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", I18nManager.t(this.tutorialType === "basic" ? "tutorial.basic_complete_title" : "tutorial.adv_complete_title"));
    this.completionModal = modal;

    if (this.tutorialType === "basic") {
      modal.innerHTML = `
        <div class="tutorial-modal-card" style="max-width:380px;">
          <h2 style="margin:0 0 10px 0; font-size:22px; color:#38bdf8; font-weight:800;">${I18nManager.t("tutorial.basic_complete_title")}</h2>
          <p style="margin:0 0 16px 0; font-size:14px; color:#cbd5e1; line-height:1.5;">
            ${PLATFORM.features.solo ? soloCopy().goal : I18nManager.t("tutorial.basic_complete_desc").split("<br>")[0]}
          </p>
          <div style="display:flex; flex-direction:column; gap:10px;">
            <button id="btn-tutorial-start-stage" style="background:#2563eb; color:white; border:none; border-radius:8px; padding:14px 20px; font-size:15px; font-weight:700; cursor:pointer; width:100%;">
              ${I18nManager.t("tutorial.basic_complete_accept")}
            </button>
            <button id="btn-tutorial-decline-adv" style="background:#334155; color:#cbd5e1; border:none; border-radius:8px; padding:12px 20px; font-size:14px; font-weight:600; cursor:pointer; width:100%;">
              ${I18nManager.t("tutorial.basic_complete_decline")}
            </button>
          </div>
          <button id="btn-tutorial-accept-adv" class="tutorial-more-button">${I18nManager.t("lobby.tutorial_advanced")}</button>
        </div>
      `;

      document.body.appendChild(modal);
      modal.querySelector("#btn-tutorial-start-stage")?.addEventListener("click", async () => {
        modal.remove();
        await this.onTutorialFinishedCallback?.("stage");
      });

      modal.querySelector("#btn-tutorial-accept-adv")?.addEventListener("click", async () => {
        if (PLATFORM.id === "poki") await gameplay.beforeNewMatch();
        modal.remove();
        this.start(1, "advanced");
        if (this.onStepCompletedCallback) {
          await this.onStepCompletedCallback(1);
        }
        gameplay.enter("tutorial-advanced");
      });

      modal.querySelector("#btn-tutorial-decline-adv")?.addEventListener("click", async () => {
        modal.remove();
        if (this.onTutorialFinishedCallback) {
          await this.onTutorialFinishedCallback();
        }
      });
    } else {
      modal.innerHTML = `
        <div class="tutorial-modal-card" style="max-width:380px;">
          <h2 style="margin:0 0 10px 0; font-size:22px; color:#38bdf8; font-weight:800;">${I18nManager.t("tutorial.adv_complete_title")}</h2>
          <p style="margin:0 0 16px 0; font-size:14px; color:#cbd5e1; line-height:1.5;">
            ${I18nManager.t("tutorial.adv_complete_desc").split("<br>")[0]}
          </p>
          <button id="btn-tutorial-finish" style="background:#16a34a; color:white; border:none; border-radius:8px; padding:14px 28px; font-size:15px; font-weight:700; cursor:pointer; width:100%;">
            ${I18nManager.t("tutorial.adv_complete_btn")}
          </button>
        </div>
      `;

      document.body.appendChild(modal);

      modal.querySelector("#btn-tutorial-finish")?.addEventListener("click", async () => {
        modal.remove();
        if (this.onTutorialFinishedCallback) {
          await this.onTutorialFinishedCallback();
        }
      });
    }
    modal.querySelector<HTMLButtonElement>("button")?.focus();
    modal.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        modal.querySelector<HTMLButtonElement>("#btn-tutorial-decline-adv, #btn-tutorial-finish")?.click();
      } else if (event.key === "Tab") {
        const buttons = Array.from(modal.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    });
  }

  /**
   * 최초 접속 시 튜토리얼 권장 팝업 표시 (로컬스토리지 확인)
   */
  public static checkFirstVisitAndPrompt(
    onStartTutorial: () => void,
    onSkip: () => void,
  ): void {
    const isCompleted = progressStorage.getItem("has_completed_tutorial");
    if (isCompleted) {
      return;
    }

    if (document.querySelector(".tutorial-modal-overlay")) {
      return;
    }

    const modal = document.createElement("div");
    modal.className = "tutorial-modal-overlay";
    modal.innerHTML = `
      <div class="tutorial-modal-card">
        <h2 style="margin:0 0 10px 0; font-size:20px; color:#f8fafc; font-weight:800;">${I18nManager.t("tutorial.welcome_title")}</h2>
        <p style="margin:0 0 20px 0; font-size:14px; color:#94a3b8; line-height:1.5;">
          ${I18nManager.t("tutorial.welcome_desc")}
        </p>
        <div style="display:flex; flex-direction:column; gap:10px;">
          <button id="btn-start-tutorial-prompt" style="background:#2563eb; color:white; border:none; border-radius:8px; padding:14px; font-size:15px; font-weight:700; cursor:pointer;">
            ${I18nManager.t("tutorial.welcome_start_btn")}
          </button>
          <button id="btn-skip-tutorial-prompt" style="background:transparent; color:#94a3b8; border:1px solid #475569; border-radius:8px; padding:12px; font-size:13px; font-weight:600; cursor:pointer;">
            ${I18nManager.t("tutorial.welcome_skip_btn")}
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector("#btn-start-tutorial-prompt")?.addEventListener("click", () => {
      progressStorage.setItem("has_completed_tutorial", "started");
      modal.remove();
      onStartTutorial();
    });

    modal.querySelector("#btn-skip-tutorial-prompt")?.addEventListener("click", () => {
      progressStorage.setItem("has_completed_tutorial", "skipped");
      modal.remove();
      onSkip();
    });
  }
}

export const tutorialManager = new TutorialManager();
