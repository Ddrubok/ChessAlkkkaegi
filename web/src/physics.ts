import { STRATEGY_STAT_STEP } from "./strategy-deck";
import RAPIER from "@dimforge/rapier3d-compat";
import type {
  ChessSetMeta,
  ColliderPoint,
  PieceMeta,
} from "./assets";
import {
  FIXED_STEP,
  getPieceFriction,
  getPieceWeightMultiplier,
  GRAVITY_Y,
  PIECE_ANGULAR_DAMPING,
  PIECE_DENSITY,
  PIECE_FRICTION,
  PIECE_LINEAR_DAMPING,
  PIECE_RESTITUTION,
  PRE_SETTLE_MAX_STEPS,
  WORLD_LENGTH_UNIT,
  type PieceType,
} from "./config";
import type { GameMode } from "./game-mode";
import type { PieceInstance } from "./layout";
import type { HotseatMapRuntime } from "./maps/hotseat-map-types";
import {
  computeBoardFloorRectangles,
  computeBoardHoleRectangles,
  createBoardFloorLayoutKey,
  type BoardFloorRectangle,
  type BoardHoleRectangle,
} from "./holes";
import {
  computeStageBoardHalfExtent,
  computeStagePieceScale,
  computeStageSpawnPose,
  computeUpgradeWeightFraction,
  selectStageSpawnInstances,
  type StageSpawnOptions,
} from "./stage";
import {
  computePinballObstacleDefinitions,
  hasPinballObstacles,
  type PinballObstacleDefinition,
} from "./obstacles";
import {
  computeBreakableWallSegments,
  computePocketKingBaseRadius,
  computePocketWallSegments,
  hasBreakableWalls,
  hasPocketWalls,
  type BreakableWallSegmentDefinition,
} from "./walls";

export interface PieceMassProperties {
  mass: number;
  localCom: {
    x: number;
    y: number;
    z: number;
  };
  principalInertia: {
    x: number;
    y: number;
    z: number;
  };
}

export interface SpawnTranslation {
  x: number;
  y: number;
  z: number;
}

export interface SpawnRotation {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface PieceBodyBinding {
  // 개체 상태와 렌더 메시를 같은 id로 다시 찾기 위한 원본 인스턴스다.
  instance: PieceInstance;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  // 이동량을 월드 원점이 아니라 실제 스폰 위치에서 재기 위한 기준점이다.
  spawnTranslation: SpawnTranslation;
  // 포복 시작도 다시 검증할 수 있도록 보존하는 의도된 스폰 회전이다.
  spawnRotation: SpawnRotation;
  // 밑동 추를 반복 조절해도 복리로 커지지 않도록 최초 hull 질량을 보존한다.
  originalHullMass: number;
  densityScale: number;
  // 추가 점 질량과 합성된 목표 무게중심을 검증하기 위한 최초 로컬 무게중심이다.
  originalLocalCom: SpawnTranslation;
  // 밑동 추의 로컬 높이를 메시 자세와 무관하게 계산하는 원본 말 높이다.
  localPieceHeight: number;
  // 렌더 메시와 콜라이더에 함께 적용된 현재 균일 크기 배율이다.
  uniformScale: number;
  // 조절판 추가 질량과 별도로 합성해야 하는 스테이지·런 카드 추가 질량 합계다.
  upgradeAdditionalMass: number;
}

export interface BreakableWallPhysicsBinding {
  // 물리·렌더가 같은 내구 변형과 벽 조각 상태를 참조하는 고정 배치 정의다.
  definition: BreakableWallSegmentDefinition;
  // 다음 fixed step 직전까지 반사를 유지하는 고정 강체다.
  body: RAPIER.RigidBody;
  // 말과의 실제 solver contact를 조회하는 박스 콜라이더다.
  collider: RAPIER.Collider;
  // 파괴 변형에서만 서로 다른 말과 재접촉을 합쳐 최대 두 번까지 누적하는 타격 수다.
  hitCount: number;
  // 파괴 변형에서 같은 말의 정지·슬라이딩 접촉을 중복 계수하지 않는 직전 접촉 집합이다.
  touchingPieceIds: Set<string>;
  // 파괴 변형의 두 번째 타격 반사가 끝난 뒤 다음 step 직전에 제거할 예약 상태다.
  pendingDestruction: boolean;
}

export interface BreakableWallHit {
  // 새 접촉을 만든 말의 결정적 식별자다.
  pieceId: string;
  // 새 접촉을 받은 벽 조각의 결정적 식별자다.
  wallId: string;
  // 이번 접촉까지 포함한 조각의 누적 타격 수다.
  hitCount: number;
}

export interface PinballObstaclePhysicsBinding {
  // 물리·렌더가 같은 셀·위치·치수를 참조하는 고정 원기둥 정의다.
  definition: PinballObstacleDefinition;
  // 발사나 충돌에도 움직이지 않는 고정 강체다.
  body: RAPIER.RigidBody;
  // 추가 힘 없이 실제 접촉 반사만 만드는 원기둥 콜라이더다.
  collider: RAPIER.Collider;
}

export interface PhysicsRuntime {
  recoveryMeta: ChessSetMeta;
  recoverySpawnOptions: StageSpawnOptions;
  pieceTemplates: Map<string, PieceInstance>;
  strategyDecks: {
    white: import("./strategy-deck").StrategyDeck | null;
    black: import("./strategy-deck").StrategyDeck | null;
  } | null;
  hotseatMap?: HotseatMapRuntime;
  world: RAPIER.World;
  boardBody: RAPIER.RigidBody;
  // 기존 단일 바닥 API와 호환할 대표 바닥 콜라이더다.
  boardCollider: RAPIER.Collider;
  // 구멍 가장자리와 정확히 맞물려 실제 바닥을 이루는 모든 콜라이더다.
  boardColliders: RAPIER.Collider[];
  // 렌더 보드와 대조할 현재 물리 바닥 직사각형 목록이다.
  boardFloorRectangles: BoardFloorRectangle[];
  // 현재 스테이지에서 실제로 비워 둔 구멍 직사각형 목록이다.
  boardHoleRectangles: BoardHoleRectangle[];
  // 반폭이 같아도 스테이지 4→5에서 바닥을 재구축하도록 비교하는 값 기반 키다.
  boardFloorLayoutKey: string;
  boardTop: number;
  // 렌더 판과 매 리셋마다 일치 여부를 검사하는 현재 물리 바닥 반폭이다.
  boardHalfExtent: number;
  // 체스 판 셀 크기
  cellSize: number;
  // 현재 물리 월드가 목표로 하는 대전 모드다.
  gameMode?: GameMode;
  pieces: Map<string, PieceBodyBinding>;
  // 스테이지 3~8의 파괴·불파괴 변형을 같은 바디 생성 경로로 관리하는 외곽 벽 조각표다.
  breakableWalls: Map<string, BreakableWallPhysicsBinding>;
  // 다음 step 경계에서 제거된 조각을 렌더와 검증이 확인하는 id 집합이다.
  destroyedBreakableWallIds: Set<string>;
  // 스테이지 9에서만 존재하며 내구 상태 없이 순수 접촉만 만드는 고정 원기둥 연결표다.
  pinballObstacles: Map<string, PinballObstaclePhysicsBinding>;
  // 같은 종류가 여러 개여도 디버그 표시와 로그는 한 번만 기록한다.
  massProperties: Map<PieceType, PieceMassProperties>;
}

interface SpawnAabb {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

interface BodyCreationState {
  translation: SpawnTranslation;
  rotation: SpawnRotation;
  linearVelocity: SpawnTranslation;
  angularVelocity: SpawnTranslation;
}

interface PhysicsBoardBinding {
  // 새 판 바닥을 소유하는 고정 강체다.
  body: RAPIER.RigidBody;
  // 고정 강체에 붙어 실제 접촉 범위를 만드는 직육면체 콜라이더다.
  collider: RAPIER.Collider;
  // 하나의 고정 바디에 붙어 구멍을 제외한 바닥 전체를 이루는 콜라이더들이다.
  colliders: RAPIER.Collider[];
  // 물리 콜라이더와 일대일 대응하는 바닥 직사각형 목록이다.
  floorRectangles: BoardFloorRectangle[];
  // 콜라이더를 만들지 않아 실제 낙하가 가능한 구멍 직사각형 목록이다.
  holeRectangles: BoardHoleRectangle[];
  // 같은 반폭의 서로 다른 스테이지 바닥을 구분하는 값 기반 키다.
  layoutKey: string;
  // 렌더 판의 y=0 상면과 비교할 물리 바닥 상면이다.
  top: number;
}

// 첫 로딩과 핫시트 재시작에서는 스테이지 버프를 전혀 적용하지 않는다.
const DEFAULT_STAGE_SPAWN_OPTIONS: StageSpawnOptions = {
  gameMode: "hotseat",
  stageNumber: 1,
};

/**
 * 현재 월드에 지정 반폭의 고정 보드 바디와 콜라이더를 만든다.
 */
function createPhysicsBoard(
  world: RAPIER.World,
  meta: ChessSetMeta,
  boardHalfExtent: number,
  stageOptions: StageSpawnOptions,
): PhysicsBoardBinding {
  if (!Number.isFinite(boardHalfExtent) || boardHalfExtent <= 0) {
    throw new Error(
      `물리 보드 반폭 ${boardHalfExtent}가 유한한 양수가 아닙니다.`,
    );
  }
  const boardCenterY = -meta.boardThickness / 2;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(0, boardCenterY, 0),
  );
  const holeRectangles = computeBoardHoleRectangles(
    meta.cellSize,
    stageOptions.gameMode,
    stageOptions.stageNumber,
  );
  const floorRectangles = computeBoardFloorRectangles(
    boardHalfExtent,
    holeRectangles,
  );
  const boardFriction = getPieceFriction(stageOptions.gameMode);
  const colliders = floorRectangles.map((rectangle) => {
    const halfWidth = (rectangle.maxX - rectangle.minX) / 2;
    const halfDepth = (rectangle.maxZ - rectangle.minZ) / 2;
    return world.createCollider(
      RAPIER.ColliderDesc.cuboid(
        halfWidth,
        meta.boardThickness / 2,
        halfDepth,
      )
        .setTranslation(
          (rectangle.minX + rectangle.maxX) / 2,
          0,
          (rectangle.minZ + rectangle.maxZ) / 2,
        )
        .setFriction(boardFriction)
        .setRestitution(PIECE_RESTITUTION),
      body,
    );
  });
  const collider = colliders[0];
  if (collider === undefined) {
    throw new Error("구멍 분할 뒤 물리 보드 바닥이 하나도 남지 않았습니다.");
  }
  return {
    body,
    collider,
    colliders,
    floorRectangles,
    holeRectangles,
    layoutKey: createBoardFloorLayoutKey(
      boardHalfExtent,
      floorRectangles,
    ),
    top: boardCenterY + meta.boardThickness / 2,
  };
}

/**
 * 내구 변형과 무관하게 하나의 벽 조각을 보드 상면에 고정하고 같은 마찰·반발을 적용한다.
 */
function createBreakableWallBody(
  runtime: PhysicsRuntime,
  definition: BreakableWallSegmentDefinition,
): BreakableWallPhysicsBinding {
  const body = runtime.world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed().setTranslation(
      definition.center.x,
      definition.center.y,
      definition.center.z,
    ),
  );
  const collider = runtime.world.createCollider(
    RAPIER.ColliderDesc.cuboid(
      definition.halfExtents.x,
      definition.halfExtents.y,
      definition.halfExtents.z,
    )
      .setFriction(PIECE_FRICTION)
      .setRestitution(PIECE_RESTITUTION),
    body,
  );
  return {
    definition,
    body,
    collider,
    hitCount: 0,
    touchingPieceIds: new Set(),
    pendingDestruction: false,
  };
}

/**
 * 기존 벽 바디와 타격 상태를 전부 버리고 현재 스테이지의 파괴·불파괴 벽을 처음 상태로 만든다.
 */
export function resetPhysicsBreakableWalls(
  runtime: PhysicsRuntime,
  meta: ChessSetMeta,
  stageOptions: StageSpawnOptions = DEFAULT_STAGE_SPAWN_OPTIONS,
): void {
  for (const binding of runtime.breakableWalls.values()) {
    runtime.world.removeRigidBody(binding.body);
  }
  runtime.breakableWalls.clear();
  runtime.destroyedBreakableWallIds.clear();
  const breakable = hasBreakableWalls(
    stageOptions.gameMode,
    stageOptions.stageNumber,
  );
  const pocket = hasPocketWalls(
    stageOptions.gameMode,
    stageOptions.stageNumber,
  );
  if (!breakable && !pocket) {
    return;
  }
  const definitions = breakable
    ? computeBreakableWallSegments(
        runtime.boardHalfExtent,
        runtime.boardTop,
        meta.cellSize,
      )
    : computePocketWallSegments(
        runtime.boardHalfExtent,
        runtime.boardTop,
        computePocketKingBaseRadius(
          meta.pieces.King.colliderPoints,
          meta.pieces.King.bounds.y,
        ),
      );
  for (const definition of definitions) {
    runtime.breakableWalls.set(
      definition.id,
      createBreakableWallBody(runtime, definition),
    );
  }
}

/**
 * 기존 핀볼 원기둥을 모두 버리고 스테이지 9에서만 같은 설정표로 여섯 개를 다시 만든다.
 */
export function resetPhysicsPinballObstacles(
  runtime: PhysicsRuntime,
  meta: ChessSetMeta,
  stageOptions: StageSpawnOptions = DEFAULT_STAGE_SPAWN_OPTIONS,
): void {
  for (const binding of runtime.pinballObstacles.values()) {
    runtime.world.removeRigidBody(binding.body);
  }
  runtime.pinballObstacles.clear();
  if (
    !hasPinballObstacles(
      stageOptions.gameMode,
      stageOptions.stageNumber,
    )
  ) {
    return;
  }
  const definitions = computePinballObstacleDefinitions(
    meta.cellSize,
    runtime.boardTop,
  );
  for (const definition of definitions) {
    const body = runtime.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        definition.center.x,
        definition.center.y,
        definition.center.z,
      ),
    );
    const collider = runtime.world.createCollider(
      RAPIER.ColliderDesc.cylinder(
        definition.halfHeight,
        definition.radius,
      )
        .setFriction(PIECE_FRICTION)
        .setRestitution(PIECE_RESTITUTION),
      body,
    );
    runtime.pinballObstacles.set(definition.id, {
      definition,
      body,
      collider,
    });
  }
}

/**
 * 모든 말·벽 쌍의 solver contact를 id 순으로 훑어 거짓→참 전이만 타격으로 계수한다.
 */
export function scanBreakableWallContacts(
  runtime: PhysicsRuntime,
): BreakableWallHit[] {
  const hits: BreakableWallHit[] = [];
  const pieces = [...runtime.pieces.values()].sort((left, right) =>
    left.instance.id < right.instance.id
      ? -1
      : left.instance.id > right.instance.id
        ? 1
        : 0,
  );
  const walls = [...runtime.breakableWalls.values()].sort(
    (left, right) =>
      left.definition.index - right.definition.index,
  );
  for (const wall of walls) {
    if (wall.definition.variant !== "breakable") {
      // 포켓 벽은 같은 접촉 스캔을 지나도 내구도·균열 상태를 절대 만들지 않는다.
      wall.hitCount = 0;
      wall.touchingPieceIds.clear();
      wall.pendingDestruction = false;
      continue;
    }
    if (wall.pendingDestruction) {
      continue;
    }
    const currentTouchingPieceIds = new Set<string>();
    for (const piece of pieces) {
      let touching = false;
      runtime.world.contactPair(
        piece.collider,
        wall.collider,
        (manifold) => {
          if (manifold.numSolverContacts() > 0) {
            touching = true;
          }
        },
      );
      if (!touching) {
        continue;
      }
      const pieceId = piece.instance.id;
      currentTouchingPieceIds.add(pieceId);
      if (!wall.touchingPieceIds.has(pieceId)) {
        wall.hitCount += 1;
        hits.push({
          pieceId,
          wallId: wall.definition.id,
          hitCount: wall.hitCount,
        });
        if (wall.hitCount >= 2) {
          wall.pendingDestruction = true;
          break;
        }
      }
    }
    wall.touchingPieceIds = currentTouchingPieceIds;
  }
  return hits;
}

/**
 * 직전 step에서 두 번째 타격을 받은 벽만 다음 step 직전에 제거해 반사 순서를 보장한다.
 */
export function applyPendingBreakableWallDestructions(
  runtime: PhysicsRuntime,
): string[] {
  const destroyedIds: string[] = [];
  const walls = [...runtime.breakableWalls.values()].sort(
    (left, right) =>
      left.definition.index - right.definition.index,
  );
  for (const wall of walls) {
    if (wall.definition.variant !== "breakable") {
      wall.hitCount = 0;
      wall.pendingDestruction = false;
      continue;
    }
    if (!wall.pendingDestruction) {
      continue;
    }
    runtime.world.removeRigidBody(wall.body);
    runtime.breakableWalls.delete(wall.definition.id);
    runtime.destroyedBreakableWallIds.add(wall.definition.id);
    destroyedIds.push(wall.definition.id);
  }
  return destroyedIds;
}

/**
 * Rapier가 계산한 질량·무게중심·주관성 모멘트가 물리 계산에 쓸 수 있는지 검증한다.
 */
function readMassProperties(
  body: RAPIER.RigidBody,
  type: PieceType,
): PieceMassProperties {
  const mass = body.mass();
  const localCom = body.localCom();
  const principalInertia = body.principalInertia();
  const comFinite = [localCom.x, localCom.y, localCom.z].every(Number.isFinite);
  const inertiaPositive = [
    principalInertia.x,
    principalInertia.y,
    principalInertia.z,
  ].every((value) => Number.isFinite(value) && value > 0);
  if (
    !Number.isFinite(mass) ||
    mass <= 0 ||
    !comFinite ||
    localCom.y <= 0 ||
    !inertiaPositive
  ) {
    throw new Error(
      `${type} 질량 특성이 유효하지 않습니다: mass=${mass}, localCom=(${localCom.x}, ${localCom.y}, ${localCom.z}), principalInertia=(${principalInertia.x}, ${principalInertia.y}, ${principalInertia.z})`,
    );
  }
  return {
    mass,
    localCom: { x: localCom.x, y: localCom.y, z: localCom.z },
    principalInertia: {
      x: principalInertia.x,
      y: principalInertia.y,
      z: principalInertia.z,
    },
  };
}

/**
 * 스폰 회전까지 반영한 콜라이더 점 AABB를 만들어 모든 말 쌍의 초기 겹침을 검사한다.
 */
function computeSpawnAabb(
  binding: PieceBodyBinding,
  pieceMeta: PieceMeta,
): SpawnAabb {
  const aabb: SpawnAabb = {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
    minZ: Number.POSITIVE_INFINITY,
    maxZ: Number.NEGATIVE_INFINITY,
  };
  const rotation = binding.spawnRotation;
  for (const point of pieceMeta.colliderPoints) {
    const localX = point[0] * binding.uniformScale;
    const localY = point[1] * binding.uniformScale;
    const localZ = point[2] * binding.uniformScale;
    const ix =
      rotation.w * localX +
      rotation.y * localZ -
      rotation.z * localY;
    const iy =
      rotation.w * localY +
      rotation.z * localX -
      rotation.x * localZ;
    const iz =
      rotation.w * localZ +
      rotation.x * localY -
      rotation.y * localX;
    const iw =
      -rotation.x * localX -
      rotation.y * localY -
      rotation.z * localZ;
    const x =
      binding.spawnTranslation.x +
      ix * rotation.w +
      iw * -rotation.x +
      iy * -rotation.z -
      iz * -rotation.y;
    const y =
      binding.spawnTranslation.y +
      iy * rotation.w +
      iw * -rotation.y +
      iz * -rotation.x -
      ix * -rotation.z;
    const z =
      binding.spawnTranslation.z +
      iz * rotation.w +
      iw * -rotation.z +
      ix * -rotation.y -
      iy * -rotation.x;
    aabb.minX = Math.min(aabb.minX, x);
    aabb.maxX = Math.max(aabb.maxX, x);
    aabb.minY = Math.min(aabb.minY, y);
    aabb.maxY = Math.max(aabb.maxY, y);
    aabb.minZ = Math.min(aabb.minZ, z);
    aabb.maxZ = Math.max(aabb.maxZ, z);
  }
  return aabb;
}

/**
 * 두 말의 시작 AABB가 세 축 모두에서 양의 부피로 겹치는지 확인한다.
 */
function spawnAabbsOverlap(left: SpawnAabb, right: SpawnAabb): boolean {
  return (
    left.minX < right.maxX &&
    left.maxX > right.minX &&
    left.minY < right.maxY &&
    left.maxY > right.minY &&
    left.minZ < right.maxZ &&
    left.maxZ > right.minZ
  );
}

/**
 * 시작 상태의 모든 말 쌍을 한 번 검사하고 겹침이 있으면 잘못된 배치를 즉시 중단한다.
 */
export function validateSpawnOverlaps(
  runtime: PhysicsRuntime,
  meta: ChessSetMeta,
  allowStagePreSettle: boolean,
): void {
  const bindings = [...runtime.pieces.values()];
  const aabbs = bindings.map((binding) =>
    computeSpawnAabb(binding, meta.pieces[binding.instance.type]),
  );
  let overlapCount = 0;
  let pairCount = 0;
  for (let left = 0; left < bindings.length; left += 1) {
    for (let right = left + 1; right < bindings.length; right += 1) {
      pairCount += 1;
      if (spawnAabbsOverlap(aabbs[left], aabbs[right])) {
        overlapCount += 1;
      }
    }
  }
  console.info(
    `[물리] 시작 시 말 쌍 AABB 겹침: ${overlapCount}/${pairCount}쌍`,
  );
  const expectedPairCount =
    (bindings.length * (bindings.length - 1)) / 2;
  if (pairCount !== expectedPairCount) {
    throw new Error(
      `초기 말 쌍이 ${expectedPairCount}개가 아니라 ${pairCount}개입니다.`,
    );
  }
  if (overlapCount !== 0) {
    // 스테이지 크기 버프의 AABB는 실제 볼록 콜라이더보다 보수적이므로 사전 안정화가 최종 안전성을 판정한다.
    if (allowStagePreSettle) {
      console.info(
        `[물리] 스테이지 버프 AABB 겹침 ${overlapCount}쌍은 사전 안정화에서 실제 콜라이더로 검증합니다.`,
      );
      return;
    }
    throw new Error(`스폰 시 ${overlapCount}개 말 쌍이 겹칩니다.`);
  }
}

/**
 * 공급받은 점 집합과 밀도로 유효한 Rapier 볼록껍질 설명자를 만든다.
 */
function createPieceColliderDescriptor(
  type: PieceType,
  colliderPoints: readonly ColliderPoint[],
  density: number,
  uniformScale: number,
  friction = PIECE_FRICTION,
  densityScale = 1,
): RAPIER.ColliderDesc {
  if (!Number.isFinite(density) || density <= 0) {
    throw new Error(`${type} 콜라이더 밀도 ${density}가 유한한 양수가 아닙니다.`);
  }
  if (!Number.isFinite(densityScale) || densityScale <= 0) {
    throw new Error(`${type} densityScale must be finite and positive.`);
  }
  if (colliderPoints.length < 4) {
    throw new Error(`${type} 콜라이더 점은 최소 4개가 필요합니다.`);
  }
  if (!Number.isFinite(uniformScale) || uniformScale <= 0) {
    throw new Error(
      `${type} 콜라이더 배율 ${uniformScale}가 유한한 양수가 아닙니다.`,
    );
  }
  const colliderVertices = new Float32Array(colliderPoints.length * 3);
  for (let index = 0; index < colliderPoints.length; index += 1) {
    const point = colliderPoints[index];
    if (!point.every(Number.isFinite)) {
      throw new Error(`${type} ${index}번 콜라이더 점에 유한하지 않은 좌표가 있습니다.`);
    }
    colliderVertices[index * 3] = point[0] * uniformScale;
    colliderVertices[index * 3 + 1] = point[1] * uniformScale;
    colliderVertices[index * 3 + 2] = point[2] * uniformScale;
  }
  const descriptor = RAPIER.ColliderDesc.convexHull(colliderVertices);
  if (descriptor === null) {
    throw new Error(`${type} convexHull 콜라이더 생성에 실패했습니다.`);
  }
  return descriptor
    .setDensity(density * getPieceWeightMultiplier(type) * densityScale)
    .setFriction(friction)
    .setRestitution(PIECE_RESTITUTION);
}

/**
 * 초기 생성과 강화 교체가 같은 감쇠·수면·질량 검증 경로를 사용하도록 바디를 조립한다.
 */
function createPieceBodyFromState(
  runtime: PhysicsRuntime,
  instance: PieceInstance,
  colliderDescriptor: RAPIER.ColliderDesc,
  state: BodyCreationState,
  spawnTranslation: SpawnTranslation,
  spawnRotation: SpawnRotation,
  localPieceHeight: number,
  uniformScale: number,
  upgradeWeightFraction: number,
  forceMassLog: boolean,
  densityScale: number,
): PieceBodyBinding {
  const bodyDescriptor = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(
      state.translation.x,
      state.translation.y,
      state.translation.z,
    )
    .setRotation(state.rotation)
    .setLinvel(
      state.linearVelocity.x,
      state.linearVelocity.y,
      state.linearVelocity.z,
    )
    .setAngvel(state.angularVelocity)
    .setLinearDamping(PIECE_LINEAR_DAMPING)
    .setAngularDamping(PIECE_ANGULAR_DAMPING)
    .setCanSleep(true)
    .setSleeping(false);
  const body = runtime.world.createRigidBody(bodyDescriptor);
  const collider = runtime.world.createCollider(colliderDescriptor, body);

  const hadMassProperties = runtime.massProperties.has(instance.type);
  const properties = readMassProperties(body, instance.type);
  const upgradeAdditionalMass =
    properties.mass * upgradeWeightFraction;
  if (upgradeAdditionalMass > 0) {
    body.setAdditionalMassProperties(
      upgradeAdditionalMass,
      { x: 0, y: localPieceHeight * 0.06, z: 0 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0, w: 1 },
      false,
    );
  }
  const binding: PieceBodyBinding = {
    instance,
    body,
    collider,
    spawnTranslation,
    spawnRotation,
    originalHullMass: properties.mass,
    densityScale,
    originalLocalCom: { ...properties.localCom },
    localPieceHeight,
    uniformScale,
    upgradeAdditionalMass,
  };
  runtime.pieces.set(instance.id, binding);
  runtime.pieceTemplates.set(instance.id, instance);
  if (runtime.strategyDecks !== null) {
    applyStrategyMass(binding, runtime.strategyDecks[instance.side]);
  }
  runtime.massProperties.set(instance.type, properties);
  if (!hadMassProperties || forceMassLog) {
    console.info(
      `[물리] ${instance.type}: mass=${properties.mass.toFixed(6)}, localCom=(${properties.localCom.x.toFixed(6)}, ${properties.localCom.y.toFixed(6)}, ${properties.localCom.z.toFixed(6)}), principalInertia=(${properties.principalInertia.x.toFixed(6)}, ${properties.principalInertia.y.toFixed(6)}, ${properties.principalInertia.z.toFixed(6)})`,
    );
  }
  return binding;
}

/**
 * 한 개체의 최초 동적 바디를 만들되 교체와 동일한 생성 경로를 공유한다.
 */
export function createPieceBody(
  runtime: PhysicsRuntime,
  instance: PieceInstance,
  meta: ChessSetMeta,
  stageOptions: StageSpawnOptions = DEFAULT_STAGE_SPAWN_OPTIONS,
): PieceBodyBinding {
  if (runtime.pieces.has(instance.id)) {
    throw new Error(`물리 개체 id ${instance.id}가 이미 존재합니다.`);
  }
  const pieceMeta = meta.pieces[instance.type];
  if (pieceMeta === undefined) {
    throw new Error(`${instance.type} 콜라이더 메타데이터가 없습니다.`);
  }
  const pose = computeStageSpawnPose(instance, meta, stageOptions);
  const uniformScale = computeStagePieceScale(
    instance,
    meta,
    stageOptions,
  );
  const upgradeWeightFraction = computeUpgradeWeightFraction(
    instance,
    stageOptions,
  );
  const spawnTranslation = { ...pose.translation };
  const spawnRotation = { ...pose.rotation };
  const state: BodyCreationState = {
    translation: { ...spawnTranslation },
    rotation: { ...spawnRotation },
    linearVelocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
  };
  const effectiveMode = stageOptions.gameMode ?? runtime.gameMode;
  const friction = getPieceFriction(effectiveMode);
  const colliderDescriptor = createPieceColliderDescriptor(
    instance.type,
    pieceMeta.colliderPoints,
    PIECE_DENSITY,
    uniformScale,
    friction,
    pieceMeta.densityScale ?? 1,
  );
  return createPieceBodyFromState(
    runtime,
    instance,
    colliderDescriptor,
    state,
    spawnTranslation,
    spawnRotation,
    pieceMeta.bounds.y * uniformScale,
    uniformScale,
    upgradeWeightFraction,
    false,
    pieceMeta.densityScale ?? 1,
  );
}

/**
 * 미래 강화가 말의 형상과 질량을 경기 중 교체할 수 있도록 현재 운동 상태를 보존해 바디를 다시 만든다.
 */
export function replacePieceBody(
  runtime: PhysicsRuntime,
  instanceId: string,
  colliderPoints: readonly ColliderPoint[],
  density: number,
): PieceBodyBinding {
  const existing = runtime.pieces.get(instanceId);
  if (existing === undefined) {
    throw new Error(`교체할 물리 개체 id ${instanceId}를 찾지 못했습니다.`);
  }
  const colliderDescriptor = createPieceColliderDescriptor(
    existing.instance.type,
    colliderPoints,
    density,
    existing.uniformScale,
    existing.collider.friction(),
    existing.densityScale,
  );
  const translation = existing.body.translation();
  const rotation = existing.body.rotation();
  const linearVelocity = existing.body.linvel();
  const angularVelocity = existing.body.angvel();
  const state: BodyCreationState = {
    translation: {
      x: translation.x,
      y: translation.y,
      z: translation.z,
    },
    rotation: {
      x: rotation.x,
      y: rotation.y,
      z: rotation.z,
      w: rotation.w,
    },
    linearVelocity: {
      x: linearVelocity.x,
      y: linearVelocity.y,
      z: linearVelocity.z,
    },
    angularVelocity: {
      x: angularVelocity.x,
      y: angularVelocity.y,
      z: angularVelocity.z,
    },
  };
  const spawnTranslation = { ...existing.spawnTranslation };
  const spawnRotation = { ...existing.spawnRotation };

  runtime.world.removeCollider(existing.collider, true);
  runtime.world.removeRigidBody(existing.body);
  runtime.pieces.delete(instanceId);

  return createPieceBodyFromState(
    runtime,
    existing.instance,
    colliderDescriptor,
    state,
    spawnTranslation,
    spawnRotation,
    existing.localPieceHeight,
    existing.uniformScale,
    existing.upgradeAdditionalMass / existing.originalHullMass,
    true,
    existing.densityScale,
  );
}

/**
 * 폰 승급(프로모션): 기물 종류(type)를 바꾸고 새로운 기물의 콜라이더 점군 및 질량 특성으로 바디를 교체한다.
 */
export function promotePieceBody(
  runtime: PhysicsRuntime,
  instanceId: string,
  newType: PieceType,
  meta: ChessSetMeta,
): PieceBodyBinding {
  const existing = runtime.pieces.get(instanceId);
  if (existing === undefined) {
    throw new Error(`승급할 물리 개체 id ${instanceId}를 찾지 못했습니다.`);
  }
  const pieceMeta = meta.pieces[newType];
  if (pieceMeta === undefined) {
    throw new Error(`${newType} 메타데이터를 찾지 못했습니다.`);
  }

  // 인스턴스 타입 갱신: 공유 PIECE_INSTANCES 오염을 방지하기 위해 새 인스턴스 객체로 복사한다.
  const updatedInstance: PieceInstance = {
    ...existing.instance,
    type: newType,
  };
  const uniformScale = computeStagePieceScale(updatedInstance, meta, runtime.recoverySpawnOptions);
  const upgradeWeightFraction = computeUpgradeWeightFraction(updatedInstance, runtime.recoverySpawnOptions);

  const colliderDescriptor = createPieceColliderDescriptor(
    newType,
    pieceMeta.colliderPoints,
    PIECE_DENSITY,
    uniformScale,
    existing.collider.friction(),
    pieceMeta.densityScale ?? 1,
  );

  const translation = existing.body.translation();
  const rotation = existing.body.rotation();
  const linearVelocity = existing.body.linvel();
  const angularVelocity = existing.body.angvel();

  const state: BodyCreationState = {
    translation: {
      x: translation.x,
      y: translation.y,
      z: translation.z,
    },
    rotation: {
      x: rotation.x,
      y: rotation.y,
      z: rotation.z,
      w: rotation.w,
    },
    linearVelocity: {
      x: linearVelocity.x,
      y: linearVelocity.y,
      z: linearVelocity.z,
    },
    angularVelocity: {
      x: angularVelocity.x,
      y: angularVelocity.y,
      z: angularVelocity.z,
    },
  };

  const spawnTranslation = { ...existing.spawnTranslation };
  const spawnRotation = { ...existing.spawnRotation };
  const localPieceHeight = pieceMeta.bounds.y * uniformScale;

  runtime.world.removeCollider(existing.collider, true);
  runtime.world.removeRigidBody(existing.body);
  runtime.pieces.delete(instanceId);

  return createPieceBodyFromState(
    runtime,
    updatedInstance,
    colliderDescriptor,
    state,
    spawnTranslation,
    spawnRotation,
    localPieceHeight,
    uniformScale,
    upgradeWeightFraction,
    true,
    pieceMeta.densityScale ?? 1,
  );
}

/**
 * Rapier WASM과 월드, 평평한 보드 콜라이더, 32개 말 바디를 순서대로 준비한다.
 */
export async function createPhysicsRuntime(
  meta: ChessSetMeta,
  instances: readonly PieceInstance[],
  requestedBoardHalfExtent: number,
  stageOptions: StageSpawnOptions = DEFAULT_STAGE_SPAWN_OPTIONS,
): Promise<PhysicsRuntime> {
  await RAPIER.init();
  const runtime = createBoardRuntime(meta, requestedBoardHalfExtent, stageOptions);
  populatePhysicsPieces(runtime, meta, instances, stageOptions);
  return runtime;
}

function createBoardRuntime(
  meta: ChessSetMeta,
  requestedBoardHalfExtent: number,
  stageOptions: StageSpawnOptions,
): PhysicsRuntime {
  const world = new RAPIER.World({ x: 0, y: GRAVITY_Y, z: 0 });
  world.timestep = FIXED_STEP;
  world.lengthUnit = WORLD_LENGTH_UNIT;

  // 스테이지 기록·측정 호출자가 이전 기본 반폭을 넘겨도 헤더의 모드·단계가 실제 물리 외곽의 단일 원본이다.
  const boardHalfExtent =
    (stageOptions.gameMode === "stage" || stageOptions.gameMode === "weekly")
      ? computeStageBoardHalfExtent(
          meta.cellSize,
          stageOptions.gameMode,
          stageOptions.stageNumber,
        )
      : requestedBoardHalfExtent;
  const board = createPhysicsBoard(
    world,
    meta,
    boardHalfExtent,
    stageOptions,
  );
  return {
    recoveryMeta: meta,
    recoverySpawnOptions: stageOptions,
    pieceTemplates: new Map(),
    strategyDecks: null,
    world,
    boardBody: board.body,
    boardCollider: board.collider,
    boardColliders: board.colliders,
    boardFloorRectangles: board.floorRectangles,
    boardHoleRectangles: board.holeRectangles,
    boardFloorLayoutKey: board.layoutKey,
    boardTop: board.top,
    boardHalfExtent,
    cellSize: meta.cellSize,
    gameMode: stageOptions.gameMode,
    pieces: new Map(),
    breakableWalls: new Map(),
    destroyedBreakableWallIds: new Set(),
    pinballObstacles: new Map(),
    massProperties: new Map(),
  };
}

/**
 * 말 바디를 한 step도 진행하지 않고 고정 바닥만 새 반폭으로 교체한다.
 */
export function rebuildPhysicsBoard(
  runtime: PhysicsRuntime,
  meta: ChessSetMeta,
  boardHalfExtent: number,
  stageOptions: StageSpawnOptions = DEFAULT_STAGE_SPAWN_OPTIONS,
): void {
  const nextHoleRectangles = computeBoardHoleRectangles(
    meta.cellSize,
    stageOptions.gameMode,
    stageOptions.stageNumber,
  );
  const nextFloorRectangles = computeBoardFloorRectangles(
    boardHalfExtent,
    nextHoleRectangles,
  );
  const nextLayoutKey = createBoardFloorLayoutKey(
    boardHalfExtent,
    nextFloorRectangles,
  );
  if (runtime.boardFloorLayoutKey === nextLayoutKey) {
    if (runtime.gameMode !== stageOptions.gameMode) {
      for (const collider of runtime.boardColliders) {
        collider.setFriction(getPieceFriction(stageOptions.gameMode));
      }
      runtime.gameMode = stageOptions.gameMode;
    }
    return;
  }
  const piecePoses = new Map(
    [...runtime.pieces].map(([pieceId, binding]) => {
      const translation = binding.body.translation();
      const rotation = binding.body.rotation();
      return [
        pieceId,
        {
          translation: {
            x: translation.x,
            y: translation.y,
            z: translation.z,
          },
          rotation: {
            x: rotation.x,
            y: rotation.y,
            z: rotation.z,
            w: rotation.w,
          },
        },
      ];
    }),
  );
  runtime.world.removeRigidBody(runtime.boardBody);
  const board = createPhysicsBoard(
    runtime.world,
    meta,
    boardHalfExtent,
    stageOptions,
  );
  runtime.boardBody = board.body;
  runtime.boardCollider = board.collider;
  runtime.boardColliders = board.colliders;
  runtime.boardFloorRectangles = board.floorRectangles;
  runtime.boardHoleRectangles = board.holeRectangles;
  runtime.boardFloorLayoutKey = board.layoutKey;
  runtime.boardTop = board.top;
  runtime.boardHalfExtent = boardHalfExtent;
  runtime.gameMode = stageOptions.gameMode;
  for (const [pieceId, pose] of piecePoses) {
    const binding = runtime.pieces.get(pieceId);
    if (binding === undefined) {
      throw new Error(
        `물리 보드 재구축 중 ${pieceId} 말 바디가 사라졌습니다.`,
      );
    }
    const translation = binding.body.translation();
    const rotation = binding.body.rotation();
    if (
      translation.x !== pose.translation.x ||
      translation.y !== pose.translation.y ||
      translation.z !== pose.translation.z ||
      rotation.x !== pose.rotation.x ||
      rotation.y !== pose.rotation.y ||
      rotation.z !== pose.rotation.z ||
      rotation.w !== pose.rotation.w
    ) {
      throw new Error(
        `물리 보드 재구축이 ${pieceId} 말 자세를 변경했습니다.`,
      );
    }
  }
  const expectedBodyCount =
    runtime.pieces.size +
    runtime.breakableWalls.size +
    runtime.pinballObstacles.size +
    1;
  const expectedColliderCount =
    runtime.pieces.size +
    runtime.breakableWalls.size +
    runtime.pinballObstacles.size +
    runtime.boardColliders.length;
  if (
    runtime.world.bodies.len() !== expectedBodyCount ||
    runtime.world.colliders.len() !== expectedColliderCount
  ) {
    throw new Error(
      `물리 보드 재구축 누수 검사 실패: 바디 ${runtime.world.bodies.len()}/${expectedBodyCount}, 콜라이더 ${runtime.world.colliders.len()}/${expectedColliderCount}`,
    );
  }
}

/**
 * 첫 렌더 전에 실제 월드를 전원 수면까지 진행하고 상한 실패를 명시적으로 중단한다.
 */
export function preSettlePhysics(
  runtime: PhysicsRuntime,
): { steps: number; cpuMilliseconds: number } {
  const startedAt = performance.now();
  let steps = 0;
  while (
    steps < PRE_SETTLE_MAX_STEPS &&
    (![...runtime.pieces.values()].every(binding => binding.body.isSleeping()) ||
      [...runtime.hotseatMap?.dynamicObjects.values() ?? []].some(binding => !binding.body.isFixed() && !binding.body.isSleeping()))
  ) {
    runtime.world.step();
    steps += 1;
  }
  const cpuMilliseconds = performance.now() - startedAt;
  const sleepingCount = [...runtime.pieces.values()].filter((binding) =>
    binding.body.isSleeping(),
  ).length;
  console.info(
    `[물리] 사전 정착: ${steps} step, CPU ${cpuMilliseconds.toFixed(2)}ms, 수면 ${sleepingCount}/${runtime.pieces.size}`,
  );
  if (sleepingCount !== runtime.pieces.size) {
    throw new Error(
      `사전 정착이 ${PRE_SETTLE_MAX_STEPS} step 상한에서 실패했습니다: 수면 ${sleepingCount}/${runtime.pieces.size}`,
    );
  }
  if ([...runtime.hotseatMap?.dynamicObjects.values() ?? []].some(binding => !binding.body.isFixed() && !binding.body.isSleeping())) {
    throw new Error("Hotseat map objects failed to settle before the match.");
  }
  return { steps, cpuMilliseconds };
}

/**
 * 온라인 새 대국은 이전 판의 바디 제거 순서와 접촉 이력이 남지 않도록 월드도 교체한다.
 */
export function resetPhysicsPieces(
  runtime: PhysicsRuntime,
  meta: ChessSetMeta,
  instances: readonly PieceInstance[],
  stageOptions: StageSpawnOptions = DEFAULT_STAGE_SPAWN_OPTIONS,
): void {
  if (stageOptions.gameMode === "online") {
    const next = createBoardRuntime(meta, runtime.boardHalfExtent, stageOptions);
    try {
      populatePhysicsPieces(next, meta, instances, stageOptions);
    } catch (error) {
      next.world.free();
      throw error;
    }
    const previous = runtime.world;
    Object.assign(runtime, next);
    previous.free();
    return;
  }
  runtime.recoveryMeta = meta;
  runtime.recoverySpawnOptions = stageOptions;
  runtime.pieceTemplates.clear();
  runtime.strategyDecks = null;
  if (runtime.gameMode !== stageOptions.gameMode) {
    for (const collider of runtime.boardColliders) {
      collider.setFriction(getPieceFriction(stageOptions.gameMode));
    }
  }
  runtime.gameMode = stageOptions.gameMode;
  for (const binding of [...runtime.pieces.values()]) {
    runtime.world.removeRigidBody(binding.body);
  }
  runtime.pieces.clear();
  runtime.massProperties.clear();
  populatePhysicsPieces(runtime, meta, instances, stageOptions);
}

function populatePhysicsPieces(
  runtime: PhysicsRuntime,
  meta: ChessSetMeta,
  instances: readonly PieceInstance[],
  stageOptions: StageSpawnOptions,
): void {
  resetPhysicsBreakableWalls(runtime, meta, stageOptions);
  resetPhysicsPinballObstacles(runtime, meta, stageOptions);
  const spawnInstances = selectStageSpawnInstances(
    instances,
    stageOptions,
  );
  for (const instance of spawnInstances) {
    createPieceBody(runtime, instance, meta, stageOptions);
  }
  validateSpawnOverlaps(runtime, meta, stageOptions.gameMode === "stage" || stageOptions.gameMode === "weekly");
  const expectedBodyCount =
    spawnInstances.length +
    runtime.breakableWalls.size +
    runtime.pinballObstacles.size +
    1;
  const expectedColliderCount =
    spawnInstances.length +
    runtime.breakableWalls.size +
    runtime.pinballObstacles.size +
    runtime.boardColliders.length;
  if (
    runtime.pieces.size !== spawnInstances.length ||
    runtime.world.bodies.len() !== expectedBodyCount ||
    runtime.world.colliders.len() !== expectedColliderCount
  ) {
    throw new Error(
      `재시작 물리 연결 누수 검사 실패: 말 ${runtime.pieces.size}/${spawnInstances.length}, 바디 ${runtime.world.bodies.len()}/${expectedBodyCount}, 콜라이더 ${runtime.world.colliders.len()}/${expectedColliderCount}`,
    );
  }
}

/**
 * 온라인 전략 대전 시 양 플레이어의 전략 덱(중량 스탯)을 물리 바디에 일괄 적용한다.
 */
export function applyStrategyDecksToPhysics(
  runtime: PhysicsRuntime,
  whiteDeck: import("./strategy-deck").StrategyDeck | null,
  blackDeck: import("./strategy-deck").StrategyDeck | null,
): void {
  runtime.strategyDecks = { white: whiteDeck, black: blackDeck };
  for (const binding of runtime.pieces.values()) {
    const deck = binding.instance.side === "white" ? whiteDeck : blackDeck;
    applyStrategyMass(binding, deck);
  }
}

function applyStrategyMass(
  binding: PieceBodyBinding,
  deck: import("./strategy-deck").StrategyDeck | null,
): void {
  const weightStat = deck ? deck[binding.instance.type]?.weight ?? 0 : 0;
  const additionalMass = binding.originalHullMass * (weightStat * STRATEGY_STAT_STEP);
  binding.body.setAdditionalMassProperties(
    additionalMass,
    { x: 0, y: binding.localPieceHeight * 0.06, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0, w: 1 },
    false,
  );
  binding.upgradeAdditionalMass = additionalMass;
}

/**
 * 킹 고유 기믹: 두 기물의 물리 바디 위치(좌표)를 상호 맞바꾼다.
 */
export function swapPiecePositions(
  runtime: PhysicsRuntime,
  firstPieceId: string,
  secondPieceId: string,
): boolean {
  const firstBinding = runtime.pieces.get(firstPieceId);
  const secondBinding = runtime.pieces.get(secondPieceId);
  if (firstBinding === undefined || secondBinding === undefined) {
    return false;
  }

  const firstPos = firstBinding.body.translation();
  const secondPos = secondBinding.body.translation();

  firstBinding.body.setTranslation(
    { x: secondPos.x, y: secondPos.y, z: secondPos.z },
    true,
  );
  secondBinding.body.setTranslation(
    { x: firstPos.x, y: firstPos.y, z: firstPos.z },
    true,
  );

  firstBinding.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  firstBinding.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  secondBinding.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  secondBinding.body.setAngvel({ x: 0, y: 0, z: 0 }, true);

  firstBinding.body.sleep();
  secondBinding.body.sleep();
  return true;
}
