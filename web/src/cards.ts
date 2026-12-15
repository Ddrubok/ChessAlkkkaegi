import {
  CARD_EFFECT_SCALE,
  CARD_GRADE_SIZE_EFFECTS,
  CARD_GRADE_WEIGHT_FORCE_EFFECTS,
  PLAYER_MAX_SIZE_SCALE,
} from "./config";
import type { GameMode } from "./game-mode";

export type GeneralCardId = "size" | "weight" | "force";
export type SpecialCardId = "giantPawn" | "proneStart";
export type CardId = GeneralCardId | SpecialCardId;
export type CardGrade = 0 | 1 | 2 | 3 | 4 | 5;

export interface CardEffectTuning {
  // 실제 런 등급과 비교해 더 높은 쪽을 적용할 디버그 크기 카드 등급이다.
  debugSizeGrade: CardGrade;
  // 실제 런 등급과 비교해 더 높은 쪽을 적용할 디버그 중량 카드 등급이다.
  debugWeightGrade: CardGrade;
  // 실제 런 등급과 비교해 더 높은 쪽을 적용할 디버그 힘 카드 등급이다.
  debugForceGrade: CardGrade;
  // 중량·힘 1~5등급을 최종 효과 비율로 바꾸는 조절 가능한 교체값 표다.
  weightForceGradeEffects: readonly [
    number,
    number,
    number,
    number,
    number,
  ];
  // 크기 1~5등급을 최종 효과 비율로 바꾸는 조절 가능한 교체값 표다.
  sizeGradeEffects: readonly [
    number,
    number,
    number,
    number,
    number,
  ];
  // 계산된 크기 등급 효과에 마지막으로 곱할 카드 종류별 배수다.
  sizeEffectMultiplier: number;
  // 계산된 중량 등급 효과에 마지막으로 곱할 카드 종류별 배수다.
  weightEffectMultiplier: number;
  // 계산된 힘 등급 효과에 마지막으로 곱할 카드 종류별 배수다.
  forceEffectMultiplier: number;
  // 실제 런 카드와 합성해 다음 보드의 백 폰 구조를 바꿀 디버그 스위치다.
  giantPawnEnabled: boolean;
  // 디버그 거대 폰을 켰을 때 원래 폰 크기에 곱할 균일 배수다.
  giantPawnSizeMultiplier: number;
  // 실제 런 카드와 합성해 다음 보드의 백 말 시작 자세를 바꿀 디버그 스위치다.
  proneStartEnabled: boolean;
}

export interface UpgradeCard {
  // 런 상태에 효과를 적용할 때 사용하는 안정적인 식별자다.
  id: CardId;
  // 카드 버튼의 첫 줄에 표시할 한국어 이름이다.
  name: string;
  // 카드 버튼의 둘째 줄에 표시할 효과 또는 규칙 설명이다.
  description: string;
  // 첫 두 슬롯의 강화 카드와 세 번째 슬롯 후보인 특수 카드를 구분한다.
  category: "general" | "special";
  // 한 번 고르면 남은 런의 추첨 풀에서 빠지는 효과인지 나타낸다.
  oneShot: boolean;
  // Display-only effective card bonus fractions; each grade replaces the previous grade.
  cardBonusBefore?: number;
  cardBonusAfter?: number;
}

export interface RunCardState {
  // 크기 강화의 미획득 0부터 레전드 5까지 현재 등급이다.
  sizeGrade: CardGrade;
  // 중량 강화의 미획득 0부터 레전드 5까지 현재 등급이다.
  weightGrade: CardGrade;
  // 힘 강화의 미획득 0부터 레전드 5까지 현재 등급이다.
  forceGrade: CardGrade;
  // 거대 폰을 이미 골라 이번 런에 적용 중인지 나타낸다.
  giantPawn: boolean;
  // 포복 개시를 이미 골라 이번 런에 적용 중인지 나타낸다.
  proneStart: boolean;
  // 결정적 추첨 해시에 넣을 지금까지의 전체 선택 횟수다.
  picksSoFar: number;
}

export const CARD_GRADE_LABELS = [
  "일반",
  "중급",
  "상급",
  "최상급",
  "레전드",
] as const;

const MAX_CARD_GRADE =
  CARD_GRADE_WEIGHT_FORCE_EFFECTS.length as CardGrade;
const GENERAL_THIRD_SLOT_PERCENT = 70;

// 세 일반 강화는 개발자 해석에 따라 같은 풀에서 등급 성장하며 수치는 현재 등급 값으로 교체된다.
export const UPGRADE_CARDS: readonly UpgradeCard[] = [
  {
    id: "size",
    name: "크기 강화",
    description:
      "모델과 충돌 범위가 증가해 맞히기 쉬워지지만 상대에게도 잘 맞는다",
    category: "general",
    oneShot: false,
  },
  {
    id: "weight",
    name: "중량 강화",
    description:
      "말의 질량이 증가한다. 같은 파워의 목표 초기 발사 속도는 유지된다",
    category: "general",
    oneShot: false,
  },
  {
    id: "force",
    name: "힘 강화",
    description:
      "같은 파워에서 말의 목표 초기 발사 속도가 증가한다",
    category: "general",
    oneShot: false,
  },
  {
    id: "giantPawn",
    name: "거대 폰",
    description: "다음 단계에서 일부 폰이 제거되고 남은 폰에 크기 ×1.3 배수가 적용된다",
    category: "special",
    oneShot: true,
  },
  {
    id: "proneStart",
    name: "포복 개시",
    description: "내 말이 모두 누운 채 시작한다",
    category: "special",
    oneShot: true,
  },
];

/**
 * 강화가 하나도 없는 새 스테이지 런 카드 상태를 만든다.
 */
export function createRunCardState(): RunCardState {
  return {
    sizeGrade: 0,
    weightGrade: 0,
    forceGrade: 0,
    giantPawn: false,
    proneStart: false,
    picksSoFar: 0,
  };
}

/**
 * 비동기 보드 재생성 실패 때 정확히 되돌릴 수 있도록 런 상태를 값으로 복사한다.
 */
export function cloneRunCardState(
  state: Readonly<RunCardState>,
): RunCardState {
  return { ...state };
}

/**
 * 기존 참조를 유지한 채 패배나 모드 전환으로 모든 런 카드 효과를 지운다.
 */
export function resetRunCardState(state: RunCardState): void {
  Object.assign(state, createRunCardState());
}

/**
 * 실패한 다음 스테이지 준비를 복구하도록 저장해 둔 런 상태를 제자리에서 복원한다.
 */
export function restoreRunCardState(
  state: RunCardState,
  snapshot: Readonly<RunCardState>,
): void {
  Object.assign(state, snapshot);
}

/**
 * 카드 효과 배율을 공통 계약에 맞춰 검사한다.
 */
function validateCardEffectScale(cardEffectScale: number): void {
  if (!Number.isFinite(cardEffectScale) || cardEffectScale < 0) {
    throw new Error(
      `카드 효과 배율 ${cardEffectScale}가 유한한 음이 아닌 수가 아닙니다.`,
    );
  }
}

/**
 * 카드 종류에 맞는 0~5 등급 교체표를 반환한다.
 */
function getDefaultCardGradeEffects(
  cardId: GeneralCardId,
): readonly number[] {
  return cardId === "size"
    ? CARD_GRADE_SIZE_EFFECTS
    : CARD_GRADE_WEIGHT_FORCE_EFFECTS;
}

/**
 * 0~5 등급을 카드 종류별 기획 수치로 바꾸며 이전 등급 값은 더하지 않는다.
 */
export function computeCardGradeEffect(
  grade: CardGrade,
  cardId: GeneralCardId,
  cardEffectScale: number = CARD_EFFECT_SCALE,
  gradeEffects: readonly number[] =
    getDefaultCardGradeEffects(cardId),
): number {
  validateCardEffectScale(cardEffectScale);
  if (
    CARD_GRADE_SIZE_EFFECTS.length !== MAX_CARD_GRADE ||
    gradeEffects.length !== MAX_CARD_GRADE ||
    gradeEffects.some(
      (effect) => !Number.isFinite(effect) || effect < 0,
    )
  ) {
    throw new Error(
      "카드 등급 효과표가 5개의 유한한 음이 아닌 수로 구성되지 않았습니다.",
    );
  }
  if (
    !Number.isInteger(grade) ||
    grade < 0 ||
    grade > MAX_CARD_GRADE
  ) {
    throw new Error(`카드 등급 ${grade}가 0~5 정수가 아닙니다.`);
  }
  return grade === 0
    ? 0
    : gradeEffects[grade - 1] * cardEffectScale;
}

/**
 * 일반 강화 id에 해당하는 현재 0~5 등급을 반환한다.
 */
export function getGeneralCardGrade(
  state: Readonly<RunCardState>,
  cardId: GeneralCardId,
): CardGrade {
  if (cardId === "size") {
    return state.sizeGrade;
  }
  if (cardId === "weight") {
    return state.weightGrade;
  }
  return state.forceGrade;
}

/**
 * 일반 강화의 현재 등급 최종 효과에 조절 배율을 적용한다.
 */
export function computeGeneralCardEffect(
  state: Readonly<RunCardState>,
  cardId: GeneralCardId,
  cardEffectScale: number = CARD_EFFECT_SCALE,
): number {
  return computeCardGradeEffect(
    getGeneralCardGrade(state, cardId),
    cardId,
    cardEffectScale,
  );
}

/**
 * 디버그 카드 등급을 실제 런 카드와 합성하되 온라인에서는 로컬 값을 구조적으로 무시한다.
 */
export function computeEffectiveGeneralCardGrade(
  gameMode: GameMode,
  state: Readonly<RunCardState>,
  cardId: GeneralCardId,
  tuning?: Readonly<CardEffectTuning>,
): CardGrade {
  if (gameMode === "online") {
    return 0;
  }
  const runGrade =
    gameMode === "stage" || gameMode === "weekly" ? getGeneralCardGrade(state, cardId) : 0;
  if (tuning === undefined) {
    return runGrade;
  }
  const debugGrade =
    cardId === "size"
      ? tuning.debugSizeGrade
      : cardId === "weight"
        ? tuning.debugWeightGrade
        : tuning.debugForceGrade;
  if (
    !Number.isInteger(debugGrade) ||
    debugGrade < 0 ||
    debugGrade > MAX_CARD_GRADE
  ) {
    throw new Error(
      `디버그 카드 등급 ${debugGrade}가 0~5 정수가 아닙니다.`,
    );
  }
  return Math.max(runGrade, debugGrade) as CardGrade;
}

/**
 * 합성된 현재 등급을 조절 곡선과 카드 종류별 배수까지 포함한 최종 효과로 바꾼다.
 */
export function computeTunedGeneralCardEffect(
  gameMode: GameMode,
  state: Readonly<RunCardState>,
  cardId: GeneralCardId,
  cardEffectScale: number = CARD_EFFECT_SCALE,
  tuning?: Readonly<CardEffectTuning>,
): number {
  if (gameMode === "online") {
    return 0;
  }
  const multiplier =
    tuning === undefined
      ? 1
      : cardId === "size"
        ? tuning.sizeEffectMultiplier
        : cardId === "weight"
          ? tuning.weightEffectMultiplier
          : tuning.forceEffectMultiplier;
  if (!Number.isFinite(multiplier) || multiplier < 0) {
    throw new Error(
      `${cardId} 카드 종류별 배수 ${multiplier}가 유한한 음이 아닌 수가 아닙니다.`,
    );
  }
  return (
    computeCardGradeEffect(
      computeEffectiveGeneralCardGrade(
        gameMode,
        state,
        cardId,
        tuning,
      ),
      cardId,
      cardEffectScale,
      tuning === undefined
        ? undefined
        : cardId === "size"
          ? tuning.sizeGradeEffects
          : tuning.weightForceGradeEffects,
    ) * multiplier
  );
}

/**
 * 실제 런과 디버그 중 하나라도 켠 거대 폰을 로컬 모드에만 적용한다.
 */
export function isGiantPawnCardActive(
  gameMode: GameMode,
  state: Readonly<RunCardState>,
  tuning?: Readonly<CardEffectTuning>,
): boolean {
  return (
    gameMode !== "online" &&
    (((gameMode === "stage" || gameMode === "weekly") && state.giantPawn) ||
      tuning?.giantPawnEnabled === true)
  );
}

/**
 * 실제 런과 디버그 중 하나라도 켠 포복 개시를 로컬 모드에만 적용한다.
 */
export function isProneStartCardActive(
  gameMode: GameMode,
  state: Readonly<RunCardState>,
  tuning?: Readonly<CardEffectTuning>,
): boolean {
  return (
    gameMode !== "online" &&
    (((gameMode === "stage" || gameMode === "weekly") && state.proneStart) ||
      tuning?.proneStartEnabled === true)
  );
}

/**
 * 일반 강화의 현재 등급을 한 단계 올린다.
 */
function promoteGeneralCard(
  state: RunCardState,
  cardId: GeneralCardId,
): void {
  const nextGrade = (getGeneralCardGrade(state, cardId) +
    1) as CardGrade;
  if (cardId === "size") {
    state.sizeGrade = nextGrade;
  } else if (cardId === "weight") {
    state.weightGrade = nextGrade;
  } else {
    state.forceGrade = nextGrade;
  }
}

/**
 * 현재 크기 등급 효과가 백 일반 말의 물리 배치 상한에 닿았는지 확인한다.
 */
function isSizeAtCap(
  state: Readonly<RunCardState>,
  cardEffectScale: number,
): boolean {
  return (
    1 +
      computeGeneralCardEffect(
        state,
        "size",
        cardEffectScale,
      ) >=
    PLAYER_MAX_SIZE_SCALE
  );
}

/**
 * 스테이지와 누적 선택 수를 32비트 결정적 정수로 섞는다.
 */
function hashCardDraw(stageNumber: number, picksSoFar: number): number {
  let hash =
    Math.imul(stageNumber, 0x9e3779b1) ^
    Math.imul(picksSoFar + 1, 0x85ebca6b);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function hashCardSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 0x01000193);
  }
  return hash >>> 0;
}

/**
 * 현재 풀에서 해시가 가리키는 카드 하나를 제거해 중복 없는 슬롯을 만든다.
 */
function takeDeterministicCard(
  pool: UpgradeCard[],
  hash: number,
): UpgradeCard | null {
  if (pool.length === 0) {
    return null;
  }
  const selectedIndex = hash % pool.length;
  return pool.splice(selectedIndex, 1)[0];
}

/**
 * 일반 카드는 이번 선택으로 도달할 등급명과 실제 교체 수치를 함께 표시한다.
 */
function createDisplayedCard(
  card: UpgradeCard,
  state: Readonly<RunCardState>,
  cardEffectScale: number,
): UpgradeCard {
  if (card.category === "special") {
    return card;
  }
  const nextGrade = (getGeneralCardGrade(
    state,
    card.id as GeneralCardId,
  ) + 1) as CardGrade;
  const cardId = card.id as GeneralCardId;
  const previousEffect = computeCardGradeEffect(
    getGeneralCardGrade(state, cardId), cardId, cardEffectScale,
  );
  const actualEffect = computeCardGradeEffect(
    nextGrade,
    cardId,
    cardEffectScale,
  );
  const effectText = `카드 보너스 +${Math.round(previousEffect * 100)}% → +${Math.round(actualEffect * 100)}% (교체)`;
  return {
    ...card,
    name: `${card.name} · ${CARD_GRADE_LABELS[nextGrade - 1]}`,
    description: `${card.description} · ${effectText}`,
    cardBonusBefore: previousEffect,
    cardBonusAfter: actualEffect,
  };
}

/**
 * 레전드 일반 카드와 이미 고른 특수 카드, 크기 상한 도달 카드를 제외한다.
 */
export function getRemainingCardPool(
  state: Readonly<RunCardState>,
  cardEffectScale: number = CARD_EFFECT_SCALE,
): UpgradeCard[] {
  validateCardEffectScale(cardEffectScale);
  return UPGRADE_CARDS.filter((card) => {
    if (card.category === "general") {
      const cardId = card.id as GeneralCardId;
      return (
        getGeneralCardGrade(state, cardId) < MAX_CARD_GRADE &&
        (cardId !== "size" ||
          !isSizeAtCap(state, cardEffectScale))
      );
    }
    return card.id === "giantPawn"
      ? !state.giantPawn
      : !state.proneStart;
  });
}

/** Resolve a card's grade and bonus for the state before it is picked. */
export function getDisplayedUpgradeCard(
  cardId: CardId,
  state: Readonly<RunCardState>,
  cardEffectScale: number = CARD_EFFECT_SCALE,
): UpgradeCard | null {
  const card = getRemainingCardPool(state, cardEffectScale).find(candidate => candidate.id === cardId);
  return card ? createDisplayedCard(card, state, cardEffectScale) : null;
}

/**
 * 일반 두 장을 먼저 보장하고 세 번째를 결정적 일반 70%·특수 30%로 뽑는다.
 */
export function drawUpgradeCards(
  stageNumber: number,
  state: Readonly<RunCardState>,
  cardEffectScale: number = CARD_EFFECT_SCALE,
  seed?: string,
): UpgradeCard[] {
  if (!Number.isInteger(stageNumber) || stageNumber < 1) {
    throw new Error(
      `카드를 뽑을 스테이지 ${stageNumber}가 1 이상의 정수가 아닙니다.`,
    );
  }
  const remaining = getRemainingCardPool(
    state,
    cardEffectScale,
  );
  const generalPool = remaining.filter(
    (card) => card.category === "general",
  );
  const specialPool = remaining.filter(
    (card) => card.category === "special",
  );
  const drawn: UpgradeCard[] = [];
  // The first-stage lesson and callers without a seed retain their original draw.
  const seedMix = seed === undefined || stageNumber === 1 ? 0 : hashCardSeed(seed);
  let hash = hashCardDraw(stageNumber ^ seedMix, state.picksSoFar);
  for (
    let slot = 0;
    slot < 2 && generalPool.length > 0;
    slot += 1
  ) {
    hash = hashCardDraw(hash + slot + 1, state.picksSoFar);
    const card = takeDeterministicCard(generalPool, hash);
    if (card !== null) {
      drawn.push(card);
    }
  }

  const categoryHash = hashCardDraw(
    stageNumber ^ 0x6d2b79f5 ^ seedMix,
    state.picksSoFar + 17,
  );
  const prefersGeneral =
    categoryHash % 100 < GENERAL_THIRD_SLOT_PERCENT;
  const preferredPool = prefersGeneral
    ? generalPool
    : specialPool;
  const fallbackPool = prefersGeneral
    ? specialPool
    : generalPool;
  const thirdCard =
    takeDeterministicCard(preferredPool, categoryHash) ??
    takeDeterministicCard(fallbackPool, categoryHash);
  if (thirdCard !== null) {
    drawn.push(thirdCard);
  }

  // With a seeded run, fill a short offer when the remaining pool can supply it.
  // The legacy unseeded sequence must stay byte-for-byte compatible.
  if (seed !== undefined && stageNumber > 1 && drawn.length < 3) {
    const used = new Set(drawn.map(card => card.id));
    const available = remaining.filter(card => !used.has(card.id));
    while (drawn.length < 3 && available.length > 0) {
      const card = takeDeterministicCard(available, hashCardDraw(hash ^ seedMix, drawn.length));
      if (card) drawn.push(card);
    }
  }

  return drawn.map((card) =>
    createDisplayedCard(card, state, cardEffectScale),
  );
}

/**
 * 일반 카드는 한 등급 승급하고 특수 카드는 기존 일회성 규칙을 적용한다.
 */
export function applyCardPick(
  state: RunCardState,
  cardId: CardId,
  cardEffectScale: number = CARD_EFFECT_SCALE,
): void {
  validateCardEffectScale(cardEffectScale);
  if (cardId === "size" || cardId === "weight" || cardId === "force") {
    if (
      getGeneralCardGrade(state, cardId) >= MAX_CARD_GRADE ||
      (cardId === "size" &&
        isSizeAtCap(state, cardEffectScale))
    ) {
      throw new Error(`카드 ${cardId}는 이번 런에서 더 고를 수 없습니다.`);
    }
    promoteGeneralCard(state, cardId);
  } else if (cardId === "giantPawn") {
    if (state.giantPawn) {
      throw new Error(`카드 ${cardId}는 이번 런에서 더 고를 수 없습니다.`);
    }
    state.giantPawn = true;
  } else {
    if (state.proneStart) {
      throw new Error(`카드 ${cardId}는 이번 런에서 더 고를 수 없습니다.`);
    }
    state.proneStart = true;
  }
  state.picksSoFar += 1;
}

/**
 * 로컬 모드의 실제·디버그 힘 등급을 합성하고 온라인에서는 항상 중립 배율을 반환한다.
 */
export function computePlayerLaunchSpeedMultiplier(
  gameMode: GameMode,
  state: Readonly<RunCardState>,
  permanentForceBonus = 0,
  cardEffectScale: number = CARD_EFFECT_SCALE,
  tuning?: Readonly<CardEffectTuning>,
): number {
  validateCardEffectScale(cardEffectScale);
  if (
    !Number.isFinite(permanentForceBonus) ||
    permanentForceBonus < 0
  ) {
    throw new Error(
      `영구 힘 보너스 ${permanentForceBonus}가 유한한 음이 아닌 수가 아닙니다.`,
    );
  }
  if (gameMode === "online") {
    return 1;
  }
  return (
    1 +
    computeTunedGeneralCardEffect(
      gameMode,
      state,
      "force",
      cardEffectScale,
      tuning,
    ) +
    (gameMode === "stage" ? permanentForceBonus : 0)
  );
}
