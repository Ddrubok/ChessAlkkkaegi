import { uiText } from "./ui-text";
import {
  BufferGeometry,
  Matrix4,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Spherical,
  Vector2,
  Vector3,
} from "three";
import { I18nManager } from "./i18n";
import { soloRunText } from "./solo-run-copy";
import type { SoloHumanShot } from "./solo-run";
import {
  beginAim,
  beginDirectedAim,
  cancelAim,
  freezeCameraBasis,
  handleAimPieceRemoved,
  isKnightPiece,
  isRookPiece,
  getAimMaxPower,
  isBishopPiece,
  selectAimPiece,
  setAimApplicationPoint,
  prepareLaunchFeedback,
  updateAimPointer,
  updateDirectedAim,
  type AimRuntime,
  type LaunchRequest,
} from "./aim";
import {
  clearStrikePreview,
  computeStrikeApplicationPoint,
  isRedDotHit,
  setAimPower,
  showAimError,
  updateStrikePreview,
  setStrikePointOverride,
  clearStrikePointOverride,
  resolveStrikeApplicationPoint,
  type AimParametersRuntime,
  type StrikeSolution,
} from "./aimparams";
import {
  CAMERA_PITCH_DEG,
  CAMERA_TARGET_TRANSITION_SECONDS,
  CAM_MIN_DISTANCE,
  CAM_PITCH_MAX,
  CAM_PITCH_MIN,
  MAX_DRAG_PIXELS,
  TOUCH_PIECE_HIT_RADIUS_PIXELS,
  TOUCH_RED_DOT_HIT_RADIUS_MULTIPLIER,
} from "./config";
import "./game-hud.css";
import "./input.css";
import "./piece-hover.css";
import { createPieceHover } from "./piece-hover";
import { inputCancelCopy } from "./input-cancel-copy";
import { aimPowerPercent, computeViewportPowerDistance, getMousePowerDistance, MOUSE_POWER_EXPONENT, powerAtPullDistance, powerControlsCopy, pullDistanceForPower, rayDistanceToRectEdge, subscribeMousePowerDistance } from "./power-controls";
import {
  isCoarsePointerEnvironment,
  isTouchPointerEvent,
} from "./input-capability";
import type { PhysicsRuntime } from "./physics";
import {
  centerBoardProjection,
  computeBoardProjectionOffset,
  hideAimOccluders,
  restoreHiddenPieceMeshes,
  type SceneRuntime,
} from "./scene";
import { playPieceClickSound } from "./sound";
import {
  createStrikePointPanel,
  pickStrikePointFromPanel,
  updateStrikePointPanel,
  type StrikePointPanelRuntime,
} from "./strike-panel";

export type PointerState =
  | "idle"
  | "selected-preview"
  | "aiming"
  | "charging"
  | "launch"
  | "cancel";
export type InputMode = "classic" | "billiards";

export interface ScreenSpacePieceCandidate {
  // 선택 정책을 이미 통과한 말의 안정적인 런타임 식별자다.
  pieceId: string;
  // 월드 위치를 현재 카메라와 캔버스 영역으로 투영한 클라이언트 X 좌표다.
  clientX: number;
  // 월드 위치를 현재 카메라와 캔버스 영역으로 투영한 클라이언트 Y 좌표다.
  clientY: number;
}

export interface ScreenSpacePointer {
  // 이벤트별 마우스·터치 구분에 사용하는 브라우저 포인터 종류다.
  pointerType: string;
  // 터치 중심의 클라이언트 X 좌표다.
  clientX: number;
  // 터치 중심의 클라이언트 Y 좌표다.
  clientY: number;
}

export type BilliardsTouchPointerRoute =
  | "red-dot-aim"
  | "orbit"
  | "blocked";

export interface BilliardsTouchPointerContext {
  // 선택된 말이 있어 빨간 점 조준을 시작할 수 있는지 나타낸다.
  hasSelectedPiece: boolean;
  // 타점 선택 중에는 모든 캔버스 터치를 카메라에 양보한다.
  strikeMode: boolean;
  // 현재 터치가 확대된 빨간 점 화면 반경 안에 있는지 나타낸다.
  redDotHit: boolean;
  // 입력 런타임이 이미 조준 포인터 또는 탭 후보를 추적 중인지 나타낸다.
  activeInputPointer: boolean;
  // OrbitControls가 소유한 현재 터치 포인터 수다.
  orbitTouchCount: number;
}

interface CameraPolicy {
  // 모드 전환 뒤 같은 카메라 계약을 복원할 전략 식별자다.
  mode: InputMode;
  // OrbitControls의 polar 제한으로 변환할 월드 피치 범위다.
  minPitchDegrees: number;
  maxPitchDegrees: number;
  // 선택 말 AABB 중심과 판 중심 중 공전 기준을 고른다.
  usesSelectedTarget: boolean;
}

interface CameraTransition {
  // 실제 시간 보간이 TIME_SCALE 영향을 받지 않게 하는 시작 시각이다.
  startedAt: number;
  fromTarget: Vector3;
  toTarget: Vector3;
  fromSpherical: Spherical;
  toSpherical: Spherical;
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
  fromProjectionOffset: number;
  toProjectionOffset: number;
}

interface PointerGesture {
  // 하나의 상태 기계에서 클래식·당구식 탭·빨간 점 충전을 구분한다.
  source:
    | "classic-canvas"
    | "billiards-canvas"
    | "red-dot"
    | "strike-surface";
  startX: number;
  startY: number;
  pointerType?: string;
  powerExponent?: number;
  maximumDistance: number;
  // 포인터 시작 때의 최근접 교차만 탭 release까지 보존한다.
  candidatePieceId: string | null;
  // 조준 시작 시 viewport로 고정한 이번 드래그의 최대 세기 거리다.
  maxDragPixels: number;
  // A settings change invalidates the whole gesture instead of changing its scale mid-pull.
  mousePowerDistance: number;
}

export interface LaunchQueueOutcome {
  accepted: boolean;
  reason: string | null;
}

export interface InputModeStrategy {
  cameraPolicy: CameraPolicy;
  usesHitPoint: boolean;
  computeLaunchDirection: (runtime: InputRuntime) => Vector3;
  computeApplicationPoint: (runtime: InputRuntime) => Vector3;
  onAimBegin: (
    runtime: InputRuntime,
    pieceId: string,
    event?: PointerEvent,
  ) => void;
  onAimCancel: (runtime: InputRuntime) => void;
}

export interface InputPolicy {
  // 결과 화면 동안 포인터·키·카메라 입력을 한 가드로 막는 매치 상태 판정이다.
  isInputBlocked: () => boolean;
  // AI가 공유 조준 표시를 소유할 때 플레이어 선택 정리만 건너뛰는 판정이다.
  isExternalAimActive: () => boolean;
  canSelectPiece: (pieceId: string) => boolean;
  isPieceHoverEnabled?: () => boolean;
  canStraightenOpeningPull?: (pieceId: string) => boolean;
  isCameraRotating: () => boolean;
  launchSpeedMultiplier: (pieceId: string) => number;
  queueLaunch: (request: LaunchRequest) => LaunchQueueOutcome;
  onModeChanged: (mode: InputMode) => void;
  onInputIssue?: (issue: "weak" | "rejected" | "cancelled" | "interrupted" | "error", control: InputMode) => void;
  canKingSwap?: (pieceId: string) => boolean;
  onKingSwap?: (kingPieceId: string, targetPieceId: string) => void;
  onKingDefense?: (kingPieceId: string) => void;
}

export interface InputRuntime {
  resizeZoom?: { preferred: number; fitted: number };
  // 입력 판정에서 렌더 메시와 물리 바디를 같은 id로 찾기 위한 런타임 연결이다.
  sceneRuntime: SceneRuntime;
  physicsRuntime: PhysicsRuntime;
  aimRuntime: AimRuntime;
  aimParametersRuntime: AimParametersRuntime;
  soloRetryPowerReminder: Pick<SoloHumanShot, "piece" | "power"> | null;
  policy: InputPolicy;
  pieceHover: ReturnType<typeof createPieceHover>;
  pieceOutlineEnabled: boolean;
  hoveredPieceId: string | null;
  strategies: Record<InputMode, InputModeStrategy>;
  strategy: InputModeStrategy;
  mode: InputMode;
  raycaster: Raycaster;
  pointerNdc: Vector2;
  selectablePieceIds: Set<string>;
  state: PointerState;
  activePointerId: number | null;
  activeCaptureElement: HTMLElement | null;
  gesture: PointerGesture | null;
  // 표면 드래그에서 다음 프레임에 적용할 마지막 좌표다.
  strikeSurfacePending: { clientX: number; clientY: number } | null;
  // OrbitControls가 소유한 터치 집합을 추적해 추가 손가락이 조준으로 전환되지 않게 한다.
  orbitTouchPointerIds: Set<number>;
  cameraTransition: CameraTransition | null;
  preparedStrikeSolution: StrikeSolution | null;
  // 수평 성분이 퇴화할 때 직전 유효 방위를 유지해 높은 피치에서도 방향을 안정시킨다.
  lastValidAzimuth: number;
  // 실제 경과 시간으로 직접 구면좌표를 적분할 키 상태와 직전 갱신 시각이다.
  heldCameraKeys: Set<string>;
  lastUpdateTime: number | null;
  // 공유 재질을 건드리지 않고 조준 ray 앞의 메시만 복원하기 위한 id 목록이다.
  hiddenPieceIds: Set<string>;
  failureReason: string | null;
  // 선택 말과 빨간 점을 프러스텀 안에 두는 현재 최소 거리다.
  adaptiveCloseDistance: number | null;
  modeToggle: HTMLElement;
  // 담돌받기 / 타점선택 앙션 바.
  actionBar: HTMLElement;
  // true이면 기물 표면 탭으로 타점을 지정한다.
  strikeMode: boolean;
  // 3D 직접 클릭과 같은 override를 편집하는 확대 정면 패널 런타임이다.
  strikePointPanel: StrikePointPanelRuntime;
  // 패널 드래그의 포인터·시작 기물·프레임별 마지막 좌표다.
  strikePanelPointerId: number | null;
  strikePanelPieceId: string | null;
  strikePanelPending: { clientX: number; clientY: number } | null;
  // 킹 위치 변경 대상 기물 선택 모드 활성화 여부
  kingSwapMode: boolean;
  // 킹 위치 변경 안내 배너 엘리먼트
  kingSwapBanner: HTMLElement;
  // 발사 조준 취소 제어 UI 엘리먼트
  cancelControl?: HTMLElement;
  cancelControlTitle?: HTMLElement;
  cancelControlHint?: HTMLElement;
  cancelFeedback?: HTMLElement;
  reachabilityFeedback?: HTMLElement;
  isPointerOverCancel?: boolean;
}

// 탭과 카메라 공전 드래그를 같은 캔버스 포인터에서 구별하는 최대 이동 거리다.
const TAP_MAX_DISTANCE_PIXELS = 6;
const TOUCH_POWER_DISTANCE_PIXELS = 72;

// 작은 빨간 점을 손가락으로도 안정적으로 누르게 하는 최소 화면 히트 반경이다.
const RED_DOT_HIT_RADIUS_PIXELS = 24;

// 모드 선택을 새로고침 뒤에도 유지하는 브라우저 저장 키다.
const INPUT_MODE_STORAGE_KEY = "chessAlkkagi.inputMode";

// 판·구·빨간 점이 화면 경계에 붙지 않도록 프러스텀 제약을 안쪽으로 줄이는 배율이다.
const CAMERA_CLOSE_FIT_MARGIN = 1.08;

// ponytail: strike mode scales the adaptive distance by this factor for a closer look at the piece surface.
const STRIKE_MODE_ZOOM_SCALE = 0.6;

// GLTF accessor에서 만든 보수적 구 대신 실제 POSITION 정점 구를 geometry마다 한 번만 계산한다.
const EXACT_BOUNDING_SPHERE_GEOMETRIES = new WeakSet<BufferGeometry>();

// 카메라 직접 적분에 참여하는 물리 키의 단일 목록이다.
const CAMERA_KEY_CODES = new Set([
  "KeyA",
  "KeyD",
  "KeyW",
  "KeyS",
]);

/**
 * 공전 중심이 선택 말에 있어도 판 네 모서리·말 구·빨간 점이 프러스텀 안에 드는 최소 거리를 계산한다.
 */
export function computeAdaptiveCloseDistance(
  camera: PerspectiveCamera,
  mesh: Mesh,
  target: Vector3,
  redDot: Vector3,
  boardHalfExtent: number,
  phi: number,
  theta: number,
): number {
  if (!EXACT_BOUNDING_SPHERE_GEOMETRIES.has(mesh.geometry)) {
    mesh.geometry.computeBoundingSphere();
    EXACT_BOUNDING_SPHERE_GEOMETRIES.add(mesh.geometry);
  }
  const localSphere = mesh.geometry.boundingSphere;
  if (localSphere === null) {
    throw new Error(`${mesh.name} 근접 거리용 bounding sphere가 없습니다.`);
  }
  mesh.updateMatrixWorld(true);
  const sphere = localSphere.clone().applyMatrix4(mesh.matrixWorld);
  const back = new Vector3().setFromSpherical(
    new Spherical(1, phi, theta),
  );
  const forward = back.clone().negate();
  const right = forward
    .clone()
    .cross(new Vector3(0, 1, 0))
    .normalize();
  const cameraUp = right.clone().cross(forward).normalize();
  const verticalHalfFov = MathUtils.degToRad(camera.fov / 2);
  const horizontalHalfFov = Math.atan(
    Math.tan(verticalHalfFov) * camera.aspect,
  );

  const sphereOffset = sphere.center.clone().sub(target);
  const sphereAlong = sphereOffset.dot(forward);
  const sphereHorizontal = Math.abs(sphereOffset.dot(right));
  const sphereVertical = Math.abs(sphereOffset.dot(cameraUp));
  // 평면까지의 부호 거리에서 구 반지름을 빼는 정확한 sphere-frustum 조건을 거리 식으로 푼다.
  const sphereDistance = Math.max(
    sphereHorizontal / Math.tan(horizontalHalfFov) +
      (sphere.radius * CAMERA_CLOSE_FIT_MARGIN) /
        Math.sin(horizontalHalfFov) -
      sphereAlong,
    sphereVertical / Math.tan(verticalHalfFov) +
      (sphere.radius * CAMERA_CLOSE_FIT_MARGIN) /
        Math.sin(verticalHalfFov) -
      sphereAlong,
    camera.near +
      sphere.radius * CAMERA_CLOSE_FIT_MARGIN -
      sphereAlong,
  );

  const dotOffset = redDot.clone().sub(target);
  const dotAlong = dotOffset.dot(forward);
  const dotDistance = Math.max(
    (Math.abs(dotOffset.dot(right)) * CAMERA_CLOSE_FIT_MARGIN) /
      Math.tan(horizontalHalfFov) -
      dotAlong,
    (Math.abs(dotOffset.dot(cameraUp)) * CAMERA_CLOSE_FIT_MARGIN) /
      Math.tan(verticalHalfFov) -
      dotAlong,
    camera.near - dotAlong,
  );
  let boardDistance = 0;
  for (const x of [-boardHalfExtent, boardHalfExtent]) {
    for (const z of [-boardHalfExtent, boardHalfExtent]) {
      const cornerOffset = new Vector3(x, 0, z).sub(target);
      const cornerAlong = cornerOffset.dot(forward);
      boardDistance = Math.max(
        boardDistance,
        (Math.abs(cornerOffset.dot(right)) *
          CAMERA_CLOSE_FIT_MARGIN) /
          Math.tan(horizontalHalfFov) -
          cornerAlong,
        (Math.abs(cornerOffset.dot(cameraUp)) *
          CAMERA_CLOSE_FIT_MARGIN) /
          Math.tan(verticalHalfFov) -
          cornerAlong,
        camera.near - cornerAlong,
      );
    }
  }
  return Math.max(
    CAM_MIN_DISTANCE,
    boardDistance,
    sphereDistance,
    dotDistance,
  );
}

/**
 * 포인터 캡처 release도 실제 캔버스 경계 기준으로 발사와 취소를 나누게 한다.
 */
function containsClientPoint(
  element: HTMLElement,
  event: PointerEvent,
): boolean {
  const rect = element.getBoundingClientRect();
  return (
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom
  );
}

function isInsideAimReleaseArea(runtime: InputRuntime, event: PointerEvent): boolean {
  const canvas = runtime.sceneRuntime.renderer.domElement;
  if (containsClientPoint(canvas, event)) return true;
  // A classic drag may leave the board, but release must stay in the game canvas.
  if (runtime.gesture?.source === "classic-canvas") return false;
  const cancelRect = runtime.cancelControl?.hidden === false
    ? runtime.cancelControl.getBoundingClientRect()
    : undefined;
  const overAimDock =
    runtime.gesture?.source === "red-dot" &&
    cancelRect !== undefined && cancelRect.width > 0 && cancelRect.height > 0 &&
    event.clientX >= cancelRect.left && event.clientX <= cancelRect.right &&
    event.clientY >= canvas.getBoundingClientRect().bottom &&
    event.clientY < cancelRect.top;
  return overAimDock;
}

/**
 * 텍스트/숫자 직접 입력 중 WASD나 방향키를 조작 키로 가로채지 않도록 포커스 대상을 판정한다.
 */
function isTextInputTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return true;
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true;
  }
  return false;
}

/**
 * 예상하지 못한 예외도 stack을 보존해 화면과 콘솔에서 원인을 축약하지 않게 한다.
 */
function formatInteractionError(error: unknown): string {
  return error instanceof Error
    ? (error.stack ?? error.message)
    : String(error);
}

function reportInputIssue(runtime: InputRuntime, issue: "weak" | "rejected" | "cancelled" | "interrupted" | "error"): void {
  try {
    runtime.policy.onInputIssue?.(issue, runtime.mode);
  } catch {
    // Analytics observers must not change input behavior.
  }
}

/**
 * 화면에 보이는 렌더 말 중 최근접 교차 하나만 선택한다.
 */
function raycastNearestPiece(
  runtime: InputRuntime,
  event: Pick<PointerEvent, "clientX" | "clientY">,
): string | null {
  const rect = runtime.sceneRuntime.renderer.domElement.getBoundingClientRect();
  runtime.pointerNdc.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  runtime.raycaster.setFromCamera(
    runtime.pointerNdc,
    runtime.sceneRuntime.camera,
  );
  const intersections = runtime.raycaster.intersectObjects(
    [...runtime.sceneRuntime.pieceMeshes.values()].filter((mesh) => mesh.visible),
    false,
  );
  return intersections[0]?.object.name ?? null;
}

function showPieceHover(runtime: InputRuntime, event: Pick<PointerEvent, "clientX" | "clientY">): void {
  if (!runtime.policy.isPieceHoverEnabled?.() || runtime.pieceOutlineEnabled === false) return;
  if (runtime.policy.isInputBlocked() ||
      runtime.policy.isExternalAimActive() || runtime.activePointerId !== null ||
      runtime.aimRuntime.selectedPieceId !== null || runtime.kingSwapMode ||
      runtime.cameraTransition !== null) {
    hidePieceHover(runtime);
    return;
  }
  const pieceId = raycastNearestPiece(runtime, event);
  const binding = pieceId === null ? null : runtime.physicsRuntime.pieces.get(pieceId);
  const mesh = pieceId === null ? null : runtime.sceneRuntime.pieceMeshes.get(pieceId);
  if (!binding || !mesh || binding.body.translation().y < -1 || !mesh.visible) {
    hidePieceHover(runtime);
    return;
  }
  runtime.hoveredPieceId = pieceId;
  runtime.pieceHover.show(mesh, binding.instance.type);
  runtime.pieceHover.update(runtime.sceneRuntime.camera, runtime.sceneRuntime.renderer.domElement);
}

function hidePieceHover(runtime: InputRuntime): void {
  if (runtime.hoveredPieceId == null) return;
  runtime.hoveredPieceId = null;
  runtime.pieceHover?.hide();
}

/**
 * 터치일 때만 반경 안 후보 중 화면 거리가 가장 가까운 말을 고르며 동률은 id 순으로 고정한다.
 */
export function findNearestTouchPieceInScreenSpace(
  event: ScreenSpacePointer,
  candidates: readonly ScreenSpacePieceCandidate[],
  radiusPixels = TOUCH_PIECE_HIT_RADIUS_PIXELS,
): string | null {
  if (!isTouchPointerEvent(event) || radiusPixels < 0) {
    return null;
  }
  const radiusSquared = radiusPixels * radiusPixels;
  let nearestPieceId: string | null = null;
  let nearestDistanceSquared = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const distanceSquared =
      (candidate.clientX - event.clientX) ** 2 +
      (candidate.clientY - event.clientY) ** 2;
    if (
      distanceSquared > radiusSquared ||
      distanceSquared > nearestDistanceSquared ||
      (distanceSquared === nearestDistanceSquared &&
        nearestPieceId !== null &&
        candidate.pieceId >= nearestPieceId)
    ) {
      continue;
    }
    nearestPieceId = candidate.pieceId;
    nearestDistanceSquared = distanceSquared;
  }
  return nearestPieceId;
}

/**
 * 터치만 데스크톱 빨간 점 반경의 4배를 사용하고 마우스 판정은 그대로 유지한다.
 */
export function getRedDotHitRadiusPixels(
  event: Pick<ScreenSpacePointer, "pointerType">,
): number {
  return (
    RED_DOT_HIT_RADIUS_PIXELS *
    (isTouchPointerEvent(event)
      ? TOUCH_RED_DOT_HIT_RADIUS_MULTIPLIER
      : 1)
  );
}

/**
 * Keep the selected pull distance within the canvas's shared power budget.
 */
export function computeEffectiveMaxDragPixels(
  event: Pick<ScreenSpacePointer, "pointerType">,
  viewportHeight: number,
  viewportWidth?: number,
): number {
  if (isTouchPointerEvent(event)) return TOUCH_POWER_DISTANCE_PIXELS;
  const preferred = getMousePowerDistance();
  return viewportWidth === undefined ? preferred
    : computeViewportPowerDistance(preferred, viewportWidth, viewportHeight);
}

export function isArmedPowerDrag(gesture: PointerGesture): boolean {
  return gesture.maximumDistance > (isTouchPointerEvent({ pointerType: gesture.pointerType ?? "mouse" }) ? 8 : 4);
}

function updateReachability(runtime: InputRuntime, event: PointerEvent): number | undefined {
  const gesture = runtime.gesture;
  const message = runtime.reachabilityFeedback;
  if (!gesture || !message || (gesture.source !== "classic-canvas" && gesture.source !== "red-dot")) return;
  const maxPower = getAimMaxPower(runtime.aimRuntime.activeAim ?? {
    isRook: runtime.aimRuntime.selectedPieceId !== null && isRookPiece(runtime.aimRuntime.selectedPieceId, runtime.physicsRuntime.pieces),
    isBishop: runtime.aimRuntime.selectedPieceId !== null && isBishopPiece(runtime.aimRuntime.selectedPieceId, runtime.physicsRuntime.pieces),
    hasCustomSpin: runtime.aimParametersRuntime.strikePointOverride !== null,
  });
  const rect = runtime.sceneRuntime.renderer.domElement.getBoundingClientRect();
  const dock = runtime.cancelControl?.hidden === false ? runtime.cancelControl.getBoundingClientRect() : null;
  const dockTop = dock && event.clientX >= dock.left && event.clientX <= dock.right
    ? Math.max(rect.bottom, dock.top - 0.5) : rect.bottom;
  const bottom = Math.min(dockTop, Number.isFinite(window.innerHeight) ? window.innerHeight : dockTop);
  const available = gesture.source === "red-dot"
    ? Math.max(0, bottom - gesture.startY)
    : rayDistanceToRectEdge(gesture.startX, gesture.startY,
        event.clientX - gesture.startX, event.clientY - gesture.startY, rect);
  // Keep the last two pixels inside the release area. If even a practice shot
  // cannot fit, retain the warning instead of making a tap a full-power shot.
  const limit = gesture.pointerType === "touch" && available >= 44 ? available - 2 : undefined;
  const hidden = limit !== undefined || available + 0.01 >= pullDistanceForPower(maxPower, gesture.maxDragPixels, gesture.powerExponent ?? 1) ||
    (gesture.source === "classic-canvas" && event.clientX === gesture.startX && event.clientY === gesture.startY);
  if (message.hidden !== hidden) message.hidden = hidden;
  if (!hidden) {
    const copy = powerControlsCopy();
    const warning = gesture.source === "red-dot" ? copy.redDotUnavailable : copy.unavailable;
    if (message.textContent !== warning) message.textContent = warning;
  }
  return limit;
}

/**
 * 빨간 점에서 아래로 당긴 성분만 이번 드래그의 최대 거리 비율로 바꾼다.
 */
export function computeRedDotPullPower(
  startY: number,
  currentY: number,
  maxDragPixels = MAX_DRAG_PIXELS,
  maxPower = 1.0,
  powerExponent = 1,
  limit?: number,
): number {
  const downwardPixels = Math.max(currentY - startY, 0);
  return powerAtPullDistance(downwardPixels, maxDragPixels, maxPower, powerExponent, limit);
}

/**
 * 0보다 큰 아래 방향 충전만 실제 발사로 이어지게 한다.
 */
export function shouldLaunchRedDotPull(
  normalizedPower: number,
): boolean {
  return normalizedPower > 0;
}

/**
 * 당구식 터치 한 개를 조준·카메라·추가 포인터 차단 중 어디에 넘길지 결정한다.
 */
export function decideBilliardsTouchPointerRoute(
  context: BilliardsTouchPointerContext,
): BilliardsTouchPointerRoute {
  if (context.orbitTouchCount > 0) {
    return "orbit";
  }
  if (context.activeInputPointer) {
    return "blocked";
  }
  return context.hasSelectedPiece &&
    !context.strikeMode &&
    context.redDotHit
    ? "red-dot-aim"
    : "orbit";
}

/**
 * 선택 가능한 말만 현재 카메라로 투영해 터치 중심 44px 안의 최근접 후보를 찾는다.
 */
function findTouchFallbackPiece(
  runtime: InputRuntime,
  event: PointerEvent,
): string | null {
  const rect =
    runtime.sceneRuntime.renderer.domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const camera = runtime.sceneRuntime.camera;
  const worldPosition = new Vector3();
  const projectedPosition = new Vector3();
  const candidates: ScreenSpacePieceCandidate[] = [];
  for (const pieceId of runtime.selectablePieceIds) {
    if (!runtime.policy.canSelectPiece(pieceId)) {
      continue;
    }
    const mesh = runtime.sceneRuntime.pieceMeshes.get(pieceId);
    if (mesh === undefined || !mesh.visible) {
      continue;
    }
    mesh.getWorldPosition(worldPosition);
    projectedPosition.copy(worldPosition).project(camera);
    if (projectedPosition.z < -1 || projectedPosition.z > 1) {
      continue;
    }
    candidates.push({
      pieceId,
      clientX:
        rect.left + ((projectedPosition.x + 1) / 2) * rect.width,
      clientY:
        rect.top + ((1 - projectedPosition.y) / 2) * rect.height,
    });
  }
  return findNearestTouchPieceInScreenSpace(event, candidates);
}

/**
 * 현재 선택 말의 몸 원점이 아닌 월드 AABB 중심을 당구식 공전 중심으로 구한다.
 */
export function getSelectedTarget(runtime: InputRuntime): Vector3 {
  const pieceId = runtime.aimRuntime.selectedPieceId;
  if (pieceId === null) {
    return new Vector3();
  }
  const binding = runtime.physicsRuntime.pieces.get(pieceId);
  const mesh = runtime.sceneRuntime.pieceMeshes.get(pieceId);
  if (binding === undefined || mesh === undefined) {
    return new Vector3();
  }
  const translation = binding.body.translation();
  const rotation = binding.body.rotation();
  if (mesh.geometry.boundingBox === null) {
    mesh.geometry.computeBoundingBox();
  }
  const bounds = mesh.geometry.boundingBox;
  if (bounds === null) {
    throw new Error(`${pieceId} 공전 중심용 AABB가 없습니다.`);
  }
  // 실제 렌더 배율을 포함한 임시 행렬만 사용해 선택이 공유 메시 상태를 바꾸지 않게 한다.
  const matrix = new Matrix4().compose(
    new Vector3(translation.x, translation.y, translation.z),
    new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w),
    mesh.scale,
  );
  return bounds.clone().applyMatrix4(matrix).getCenter(new Vector3());
}

/**
 * 모드와 선택 상태에 맞는 target·피치·거리 계약을 실제 시간 0.25초로 복원한다.
 */
function beginCameraRestore(
  runtime: InputRuntime,
  policy: CameraPolicy,
): void {
  const controls = runtime.sceneRuntime.controls;
  const camera = runtime.sceneRuntime.camera;
  const previousDamping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = previousDamping;
  const fromTarget = controls.target.clone();
  const selected =
    policy.usesSelectedTarget &&
    runtime.aimRuntime.selectedPieceId !== null;
  const toTarget = selected ? getSelectedTarget(runtime) : new Vector3();
  const fromSpherical = new Spherical().setFromVector3(
    camera.position.clone().sub(fromTarget),
  );
  const wholeBoardDistance = runtime.sceneRuntime.minimumCameraDistance;
  const minPolarAngle = MathUtils.degToRad(
    90 - policy.maxPitchDegrees,
  );
  const maxPolarAngle = MathUtils.degToRad(
    90 - policy.minPitchDegrees,
  );
  const desiredPitch =
    policy.mode === "billiards" && selected
      ? runtime.aimParametersRuntime.tuningRuntime.settings.initialAimPitch
      : CAMERA_PITCH_DEG;
  const desiredPhi = MathUtils.clamp(
    Math.PI / 2 - MathUtils.degToRad(desiredPitch),
    minPolarAngle,
    maxPolarAngle,
  );
  const selectedId = runtime.aimRuntime.selectedPieceId;
  const selectedMesh =
    selectedId === null
      ? undefined
      : runtime.sceneRuntime.pieceMeshes.get(selectedId);
  const redDot = runtime.aimParametersRuntime.currentSolution
    ?.applicationPoint;
  let adaptiveDistance =
    selected &&
    selectedMesh !== undefined &&
    redDot !== undefined
      ? computeAdaptiveCloseDistance(
          camera,
          selectedMesh,
          toTarget,
          redDot,
          runtime.sceneRuntime.boardHalfExtent,
          desiredPhi,
          fromSpherical.theta,
        )
      : null;
  // A far-side piece should not shrink the entire board just to remain centered.
  // Strike editing keeps its close-up; ordinary aim can frame the board center.
  if (adaptiveDistance !== null && adaptiveDistance > wholeBoardDistance && !runtime.strikeMode) {
    toTarget.set(0, 0, 0);
    adaptiveDistance = computeAdaptiveCloseDistance(
      camera, selectedMesh!, toTarget, redDot!, runtime.sceneRuntime.boardHalfExtent,
      desiredPhi, fromSpherical.theta,
    );
  }
  const maxDistance =
    policy.mode === "classic"
      ? Math.max(
          wholeBoardDistance * 1.8,
          runtime.sceneRuntime.boardHalfExtent * 4,
        )
      : Math.max(wholeBoardDistance, adaptiveDistance ?? 0);
  // ponytail: keep the closer view throughout strike mode, both modes.
  const strikeZoom =
    runtime.strikeMode
      ? STRIKE_MODE_ZOOM_SCALE
      : 1;
  const minDistance =
    policy.mode === "classic"
      ? wholeBoardDistance * strikeZoom
      : selected
        ? CAM_MIN_DISTANCE
        : wholeBoardDistance;
  const desiredRadius =
    policy.mode === "classic" || !selected
      ? wholeBoardDistance
      : adaptiveDistance ?? CAM_MIN_DISTANCE;
  runtime.adaptiveCloseDistance = adaptiveDistance;
  const toSpherical = new Spherical(desiredRadius * strikeZoom, desiredPhi, fromSpherical.theta);
  const targetCamera = camera.clone();
  targetCamera.position.setFromSpherical(toSpherical).add(toTarget);
  targetCamera.lookAt(toTarget);
  runtime.cameraTransition = {
    startedAt: performance.now(),
    fromTarget,
    toTarget,
    fromSpherical,
    toSpherical,
    minDistance,
    maxDistance,
    minPolarAngle,
    maxPolarAngle,
    fromProjectionOffset: camera.view?.enabled ? camera.view.offsetY / camera.view.fullHeight : 0,
    toProjectionOffset: policy.mode === "classic" && !runtime.strikeMode
      ? computeBoardProjectionOffset(targetCamera, runtime.sceneRuntime.boardHalfExtent, runtime.sceneRuntime.boardTop) : 0,
  };
  controls.enabled = false;
}

/**
 * OrbitControls 방위각으로 카메라에서 선택 말을 향하는 안정적인 수평 발사 방향을 만든다.
 */
export function getBilliardsHorizontalDirection(
  runtime: InputRuntime,
): Vector3 {
  const azimuth = runtime.sceneRuntime.controls.getAzimuthalAngle();
  if (Number.isFinite(azimuth)) {
    runtime.lastValidAzimuth = azimuth;
  }
  const stableAzimuth = Number.isFinite(runtime.lastValidAzimuth)
    ? runtime.lastValidAzimuth
    : 0;
  return new Vector3(
    -Math.sin(stableAzimuth),
    0,
    -Math.cos(stableAzimuth),
  ).normalize();
}

/**
 * 사용자 타점과 기물별 스핀 세기 제한을 함께 반영한다.
 */
function applyStrikePointOverrideState(runtime: InputRuntime, point: Vector3): void {
  const selectedId = runtime.aimRuntime.selectedPieceId;
  setStrikePointOverride(runtime.aimParametersRuntime, point, getAimMaxPower({
    isRook: selectedId !== null && isRookPiece(selectedId, runtime.physicsRuntime.pieces),
    isBishop: selectedId !== null && isBishopPiece(selectedId, runtime.physicsRuntime.pieces),
    hasCustomSpin: true,
  }));
  const aim = runtime.aimRuntime.activeAim;
  if (aim !== null) {
    aim.hasCustomSpin = true;
    if (aim.isRook && !aim.isBishop && aim.normalizedPower > 1.0) {
      aim.normalizedPower = 1.0;
    }
  }
}

function refreshStrikePreviewOrFail(runtime: InputRuntime): boolean {
  try {
    refreshBilliardsPreview(runtime);
    return true;
  } catch (error: unknown) {
    const reason = formatInteractionError(error);
    cancelInteraction(runtime, true);
    runtime.failureReason = reason;
    showAimError(runtime.aimParametersRuntime, reason);
    return false;
  }
}

function isStrikePanelDragValid(runtime: InputRuntime): boolean {
  return runtime.mode === "billiards" && runtime.strikeMode &&
    !runtime.policy.isInputBlocked() && !runtime.policy.isExternalAimActive() &&
    runtime.strikePanelPieceId !== null &&
    runtime.aimRuntime.selectedPieceId === runtime.strikePanelPieceId;
}

/**
 * 캡처 해제 이벤트가 다시 들어와도 종료된 드래그를 재사용하지 않는다.
 */
function endStrikePanelDrag(runtime: InputRuntime): void {
  const pointerId = runtime.strikePanelPointerId;
  runtime.strikePanelPointerId = null;
  runtime.strikePanelPieceId = null;
  runtime.strikePanelPending = null;
  if (pointerId !== null && pointerId !== undefined &&
      runtime.strikePointPanel.canvas.hasPointerCapture(pointerId)) {
    runtime.strikePointPanel.canvas.releasePointerCapture(pointerId);
  }
}

function isStrikeSurfaceDragValid(runtime: InputRuntime): boolean {
  return runtime.gesture?.source === "strike-surface" &&
    runtime.mode === "billiards" && runtime.strikeMode &&
    !runtime.policy.isInputBlocked() && !runtime.policy.isExternalAimActive() &&
    runtime.gesture.candidatePieceId !== null &&
    runtime.aimRuntime.selectedPieceId === runtime.gesture.candidatePieceId;
}

// 외부 조준이 공유 상태를 소유할 수 있으므로 로컬 입력만 정리한다.
function endStrikeSurfaceDragLocal(runtime: InputRuntime): void {
  if (runtime.gesture?.source !== "strike-surface") return;
  const pointerId = runtime.activePointerId;
  const canvas = runtime.activeCaptureElement;
  runtime.activePointerId = null;
  runtime.activeCaptureElement = null;
  runtime.gesture = null;
  runtime.strikeSurfacePending = null;
  runtime.heldCameraKeys.clear();
  if (pointerId !== null && canvas?.hasPointerCapture(pointerId)) {
    canvas.releasePointerCapture(pointerId);
  }
  runtime.state = runtime.aimRuntime.selectedPieceId === null ? "idle" : "selected-preview";
  runtime.sceneRuntime.controls.enableDamping = runtime.policy.isExternalAimActive();
  runtime.sceneRuntime.controls.enabled = runtime.cameraTransition === null &&
    !runtime.policy.isCameraRotating() && !runtime.policy.isInputBlocked();
}

function applyStrikeSurfacePoint(
  runtime: InputRuntime,
  point: Pick<PointerEvent, "clientX" | "clientY">,
): void {
  if (raycastNearestPiece(runtime, point) !== runtime.aimRuntime.selectedPieceId) return;
  const hit = raycastSelectedPieceSurface(runtime, point);
  if (hit !== null) applyStrikePointOverrideState(runtime, hit);
}

function applyStrikePanelPoint(
  runtime: InputRuntime,
  clientX: number,
  clientY: number,
  snapTolerance?: number,
): boolean {
  const mesh = runtime.strikePanelPieceId === null
    ? undefined : runtime.sceneRuntime.pieceMeshes.get(runtime.strikePanelPieceId);
  if (mesh === undefined) return false;
  const point = pickStrikePointFromPanel(runtime.strikePointPanel, mesh, clientX, clientY, snapTolerance);
  if (point === null) return false;
  applyStrikePointOverrideState(runtime, point);
  return true;
}

/**
 * 현재 선택과 카메라에서 당구식 해법을 한 번 계산해 점·화살표·발사 캐시에 함께 반영한다.
 */
function refreshBilliardsPreview(
  runtime: InputRuntime,
  horizontalOverride: Vector3 | null = null,
): void {
  const pieceId = runtime.aimRuntime.selectedPieceId;
  if (pieceId === null) {
    return;
  }
  const binding = runtime.physicsRuntime.pieces.get(pieceId);
  const mesh = runtime.sceneRuntime.pieceMeshes.get(pieceId);
  if (binding === undefined || mesh === undefined) {
    throw new Error(`${pieceId} 조준 미리보기 대상을 찾지 못했습니다.`);
  }
  const horizontal =
    horizontalOverride === null
      ? getBilliardsHorizontalDirection(runtime)
      : horizontalOverride.clone().normalize();
  if (runtime.aimRuntime.activeAim?.pieceId !== pieceId) {
    const isRook = isRookPiece(pieceId, runtime.physicsRuntime.pieces);
    const isBishop = isBishopPiece(pieceId, runtime.physicsRuntime.pieces);
    const hasCustomSpin =
      runtime.aimParametersRuntime.strikePointOverride !== null;
    beginDirectedAim(
      runtime.aimRuntime,
      pieceId,
      horizontal,
      true,
      isKnightPiece(pieceId, runtime.physicsRuntime.pieces),
      isRook,
      hasCustomSpin,
      isBishop,
    );
  }
  const solution = updateStrikePreview(
    runtime.aimParametersRuntime,
    binding,
    mesh,
    horizontal,
  );
  runtime.preparedStrikeSolution = solution;
  updateDirectedAim(
    runtime.aimRuntime,
    solution.direction,
    runtime.aimParametersRuntime.normalizedPower,
  );
  setAimApplicationPoint(
    runtime.aimRuntime,
    solution.applicationPoint,
  );
  hideAimOccluders(
    runtime.sceneRuntime,
    pieceId,
    solution.applicationPoint,
    runtime.hiddenPieceIds,
  );
  if (runtime.failureReason !== null) {
    showAimError(runtime.aimParametersRuntime, runtime.failureReason);
  }
}

/**
 * 현재 시야의 전체 판 자동 거리를 갱신하되 사용자가 일부러 바꾼 가까운·먼 줌은 보존한다.
 */
function updateAdaptiveCloseDistance(runtime: InputRuntime): void {
  const pieceId = runtime.aimRuntime.selectedPieceId;
  const solution = runtime.aimParametersRuntime.currentSolution;
  if (
    runtime.mode !== "billiards" ||
    pieceId === null ||
    solution === null ||
    runtime.cameraTransition !== null
  ) {
    return;
  }
  const mesh = runtime.sceneRuntime.pieceMeshes.get(pieceId);
  if (mesh === undefined) {
    return;
  }
  const controls = runtime.sceneRuntime.controls;
  const spherical = new Spherical().setFromVector3(
    runtime.sceneRuntime.camera.position.clone().sub(controls.target),
  );
  let nextDistance = computeAdaptiveCloseDistance(
    runtime.sceneRuntime.camera,
    mesh,
    controls.target,
    solution.applicationPoint,
    runtime.sceneRuntime.boardHalfExtent,
    spherical.phi,
    spherical.theta,
  );
  // ponytail: keep the closer view while editing any strike point.
  if (runtime.strikeMode) {
    nextDistance *= STRIKE_MODE_ZOOM_SCALE;
  }
  const previousDistance = runtime.adaptiveCloseDistance;
  const followedPreviousMinimum =
    previousDistance === null ||
    Math.abs(spherical.radius - previousDistance) < 0.02;
  const deliberatelyZoomedCloser =
    previousDistance !== null &&
    spherical.radius < previousDistance - 0.02;
  controls.minDistance = CAM_MIN_DISTANCE;
  controls.maxDistance = Math.max(
    controls.maxDistance,
    nextDistance,
  );
  // 자동 구도를 따를 때만 새 전체 판 거리를 적용하고 사용자가 의도적으로 가까이 당긴 줌은 보존한다.
  if (
    followedPreviousMinimum ||
    (!deliberatelyZoomedCloser && spherical.radius < nextDistance)
  ) {
    spherical.radius = nextDistance;
    runtime.sceneRuntime.camera.position
      .setFromSpherical(spherical)
      .add(controls.target);
    runtime.sceneRuntime.camera.lookAt(controls.target);
    controls.update();
  }
  runtime.adaptiveCloseDistance = nextDistance;
}

function refreshSoloRetryPowerReminder(runtime: InputRuntime, pieceId: string | null): void {
  const reminder = runtime.soloRetryPowerReminder;
  const piece = pieceId === null ? null : runtime.physicsRuntime.pieces.get(pieceId)?.instance;
  const label = reminder && piece?.side === "white" && piece.type === reminder.piece
    ? soloRunText("previousPower", { power: aimPowerPercent(reminder.power) === "<1"
        ? "<1%" : new Intl.NumberFormat(I18nManager.getLanguage(), { style: "percent", maximumFractionDigits: 1 }).format(reminder.power) })
    : null;
  for (const element of [runtime.aimRuntime.powerReadout, runtime.aimParametersRuntime.root]) {
    if (label && reminder) {
      element.dataset.previousPower = label;
      element.dataset.previousRatio = String(reminder.power);
    } else {
      delete element.dataset.previousPower;
      delete element.dataset.previousRatio;
    }
  }
}

/** Stage scoped reminder; pass null on any board/run exit. */
export function setSoloRetryPowerReminder(
  runtime: InputRuntime,
  reminder: Pick<SoloHumanShot, "piece" | "power"> | null,
): void {
  runtime.soloRetryPowerReminder = reminder;
  refreshSoloRetryPowerReminder(runtime, runtime.aimRuntime.selectedPieceId);
}

/** 선택을 교체하고 당구식에서는 즉시 power 0 미리보기와 44도 카메라 복원을 시작한다. */
export function selectPiece(
  runtime: InputRuntime,
  pieceId: string | null,
): void {
  hidePieceHover(runtime);
  if (runtime.aimRuntime.selectedPieceId === pieceId) {
    return;
  }
  restoreHiddenPieceMeshes(
    runtime.sceneRuntime,
    runtime.hiddenPieceIds,
  );
  cancelAim(runtime.aimRuntime, true);
  clearStrikePreview(runtime.aimParametersRuntime);
  runtime.preparedStrikeSolution = null;
  runtime.adaptiveCloseDistance = null;
  runtime.failureReason = null;
  selectAimPiece(runtime.aimRuntime, pieceId);
  refreshSoloRetryPowerReminder(runtime, pieceId);
  setAimPower(runtime.aimParametersRuntime, 0);
  runtime.strikeMode = false;
  if (pieceId === null) {
    clearStrikePointOverride(runtime.aimParametersRuntime);
  }
  updateActionBar(runtime);
  runtime.state =
    pieceId !== null
      ? "selected-preview"
      : "idle";
  if (runtime.mode === "billiards" && pieceId !== null) {
    try {
      refreshBilliardsPreview(runtime);
    } catch (error: unknown) {
      const reason = formatInteractionError(error);
      cancelInteraction(runtime, true);
      beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
      runtime.failureReason = reason;
      showAimError(runtime.aimParametersRuntime, reason);
      return;
    }
  }
  beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
}

/**
 * 주어진 클라이언트 좌표가 특정 DOM 엘리먼트 영역 내에 있는지 검사한다.
 */
export function isPointerOverElement(
  element: HTMLElement | null | undefined,
  clientX: number,
  clientY: number,
): boolean {
  if (!element || element.hidden) {
    return false;
  }
  if (typeof element.getBoundingClientRect !== "function") {
    return false;
  }
  const rect = element.getBoundingClientRect();
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
}

/**
 * 숨김·캡처·키·카메라 잠금을 단일 경로에서 복구하고 선택 유지 여부만 호출자가 정한다.
 */
function cancelInteraction(
  runtime: InputRuntime,
  clearSelection: boolean,
  preservePendingLaunch = false,
): void {
  hidePieceHover(runtime);
  endStrikePanelDrag(runtime);
  const captureElement = runtime.activeCaptureElement;
  const pointerId = runtime.activePointerId;
  runtime.state = "cancel";
  if (runtime.reachabilityFeedback) runtime.reachabilityFeedback.hidden = true;
  runtime.isPointerOverCancel = false;
  runtime.sceneRuntime.renderer.domElement.classList?.remove("is-outside-aim-release");
  if (runtime.cancelControl) {
    runtime.cancelControl.hidden = true;
    runtime.cancelControl.classList.remove("is-hovered");
  }
  runtime.strategy.onAimCancel(runtime);
  cancelAim(runtime.aimRuntime, clearSelection, preservePendingLaunch);
  clearStrikePreview(runtime.aimParametersRuntime);
  restoreHiddenPieceMeshes(
    runtime.sceneRuntime,
    runtime.hiddenPieceIds,
  );
  runtime.preparedStrikeSolution = null;
  if (clearSelection) {
    runtime.adaptiveCloseDistance = null;
    runtime.strikeMode = false;
    runtime.kingSwapMode = false;
    runtime.kingSwapBanner.hidden = true;
    runtime.orbitTouchPointerIds.clear();
    clearStrikePointOverride(runtime.aimParametersRuntime);
    updateActionBar(runtime);
  }
  runtime.activePointerId = null;
  runtime.activeCaptureElement = null;
  runtime.gesture = null;
  runtime.strikeSurfacePending = null;
  // 조준 중에만 멈춘 카메라는 아직 누르고 있는 키로 계속 움직인다.
  if (clearSelection || runtime.policy.isInputBlocked()) runtime.heldCameraKeys.clear();
  if (
    captureElement !== null &&
    pointerId !== null &&
    typeof captureElement.hasPointerCapture === "function"
  ) {
    try {
      if (captureElement.hasPointerCapture(pointerId)) {
        captureElement.releasePointerCapture(pointerId);
      }
    } catch {
      // 캡처 해제 예외는 안전하게 무시
    }
  }
  const controls = runtime.sceneRuntime.controls;
  controls.enableDamping = true;
  controls.enabled =
    runtime.cameraTransition === null &&
    !runtime.policy.isCameraRotating() &&
    !runtime.policy.isInputBlocked();
  runtime.state =
    !clearSelection &&
    runtime.aimRuntime.selectedPieceId !== null
      ? "selected-preview"
      : "idle";
}
/**
 * 외부 튜닝 깨우기도 내부 취소와 동일한 정리 계약을 사용하도록 공개한다.
 */
export function cancelInputInteraction(
  runtime: InputRuntime,
  clearSelection = true,
): void {
  cancelInteraction(runtime, clearSelection);
  if (clearSelection && runtime.mode === "billiards") {
    beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
  }
}

export function handleCameraFitChanged(runtime: InputRuntime, resized = false): void {
  if (runtime.mode !== "classic" || runtime.cameraTransition) runtime.resizeZoom = undefined;
  if (runtime.gesture?.source === "classic-canvas" || runtime.gesture?.source === "red-dot") {
    cancelInputInteraction(runtime, false);
  }
  // A canceled classic pull retains the selection, but still needs the whole board.
  if (runtime.mode === "billiards" && runtime.aimRuntime.selectedPieceId !== null) return;
  if (runtime.state === "aiming" || runtime.state === "charging") return;

  const minimum = runtime.sceneRuntime.minimumCameraDistance;
  const controls = runtime.sceneRuntime.controls;
  controls.minDistance = minimum;
  controls.maxDistance = runtime.mode === "classic"
    ? Math.max(minimum * 1.8, runtime.sceneRuntime.boardHalfExtent * 4)
    : minimum;
  if (runtime.cameraTransition !== null) {
    runtime.cameraTransition.toSpherical.radius = Math.max(
      runtime.cameraTransition.toSpherical.radius,
      minimum,
    );
    runtime.cameraTransition.minDistance = minimum;
    runtime.cameraTransition.maxDistance = controls.maxDistance;
    return;
  }
  const offset = runtime.sceneRuntime.camera.position.clone().sub(controls.target);
  const distance = offset.length();
  // Undo only a forced resize zoom. The player may have zoomed manually while rotated.
  if (runtime.resizeZoom && Math.abs(distance - runtime.resizeZoom.fitted) > 1e-5) runtime.resizeZoom = undefined;
  const preferred = resized && runtime.mode === "classic" ? runtime.resizeZoom?.preferred ?? distance : distance;
  const fitted = Math.max(preferred, minimum);
  if (resized && runtime.mode === "classic") {
    runtime.resizeZoom = fitted > preferred ? { preferred, fitted } : undefined;
  }
  if (Math.abs(distance - fitted) > 1e-5) {
    runtime.sceneRuntime.camera.position.copy(controls.target).add(offset.setLength(fitted));
    runtime.sceneRuntime.camera.lookAt(controls.target);
    controls.update();
  }
}

/**
 * 현재 전략의 캐시를 복사해 고정 step 발사 큐가 소비할 불변 요청을 만든다.
 */
function buildLaunchRequest(
  runtime: InputRuntime,
): LaunchRequest | null {
  const activeAim = runtime.aimRuntime.activeAim;
  if (activeAim === null || activeAim.normalizedPower <= 0) {
    return null;
  }
  return {
    pieceId: activeAim.pieceId,
    direction: runtime.strategy.computeLaunchDirection(runtime),
    normalizedPower: activeAim.normalizedPower,
    applicationPoint:
      runtime.strategy.computeApplicationPoint(runtime),
  };
}

/**
 * 큐 승인 때만 선택 해제와 펄스를 실행하고 거절 때는 미리보기와 원인을 남긴다.
 */
function commitActiveLaunch(runtime: InputRuntime): void {
  if (runtime.state === "launch" || runtime.activePointerId === null) return;
  runtime.state = "launch";
  let request: LaunchRequest | null;
  try {
    request = buildLaunchRequest(runtime);
  } catch (error: unknown) {
    const reason = formatInteractionError(error);
    reportInputIssue(runtime, "error");
    cancelInteraction(runtime, false);
    runtime.failureReason = reason;
    showAimError(runtime.aimParametersRuntime, reason);
    return;
  }
  if (request === null) {
    reportInputIssue(runtime, "weak");
    cancelInteraction(runtime, false);
    return;
  }
  const dotPoint =
    runtime.aimParametersRuntime.currentSolution?.applicationPoint;
  if (runtime.mode === "billiards" && dotPoint !== undefined) {
    const distance = dotPoint.distanceTo(request.applicationPoint);
    console.info(
      `[조준] 빨간 점-적용점 거리=${distance.toExponential(3)}`,
    );
    if (distance > 1e-6) {
      const reason =
        `빨간 점과 실제 적용점이 ${distance}만큼 어긋났습니다.`;
      reportInputIssue(runtime, "rejected");
      cancelInteraction(runtime, false);
      runtime.failureReason = reason;
      showAimError(runtime.aimParametersRuntime, reason);
      return;
    }
  }
  let outcome: LaunchQueueOutcome;
  try {
    outcome = runtime.policy.queueLaunch(request);
  } catch (error: unknown) {
    const reason = formatInteractionError(error);
    reportInputIssue(runtime, "error");
    cancelInteraction(runtime, false);
    runtime.failureReason = reason;
    showAimError(runtime.aimParametersRuntime, reason);
    return;
  }
  if (outcome.accepted) {
    runtime.failureReason = null;
    prepareLaunchFeedback(runtime.aimRuntime, request.pieceId);
    cancelInteraction(runtime, true, true);
    return;
  }
  const reason = outcome.reason ?? uiText("launchRejected");
  reportInputIssue(runtime, "rejected");
  cancelInteraction(runtime, false);
  runtime.failureReason = reason;
  showAimError(runtime.aimParametersRuntime, reason);
}

/**
 * 클래식과 당구식이 같은 포인터 상태 기계에서 계산 전략만 교체하도록 구성한다.
 */
function createStrategies(): Record<InputMode, InputModeStrategy> {
  return {
    classic: {
      cameraPolicy: {
        mode: "classic",
        minPitchDegrees: CAMERA_PITCH_DEG,
        maxPitchDegrees: CAMERA_PITCH_DEG,
        usesSelectedTarget: false,
      },
      usesHitPoint: false,
      computeLaunchDirection: (runtime) => {
        const aim = runtime.aimRuntime.activeAim;
        if (aim === null) {
          throw new Error("클래식 발사 방향을 계산할 조준이 없습니다.");
        }
        return aim.direction.clone().normalize();
      },
      computeApplicationPoint: (runtime) => {
        const pieceId = runtime.aimRuntime.activeAim?.pieceId;
        if (pieceId === undefined) {
          throw new Error("클래식 발사 적용점이 준비되지 않았습니다.");
        }
        const binding = runtime.physicsRuntime.pieces.get(pieceId);
        const mesh = runtime.sceneRuntime.pieceMeshes.get(pieceId);
        if (binding === undefined || mesh === undefined) {
          throw new Error(`${pieceId} 클래식 적용점 대상을 찾지 못했습니다.`);
        }
        return resolveStrikeApplicationPoint(
          false,
          computeStrikeApplicationPoint(
            binding,
            mesh,
            runtime.aimParametersRuntime.tuningRuntime.settings
              .strikeHeightRatio,
          ),
          runtime.aimParametersRuntime.strikePointOverride,
        );
      },
      onAimBegin: (runtime, pieceId, event) => {
        if (event === undefined) {
          throw new Error("클래식 조준 시작 포인터가 없습니다.");
        }
        const isKnight = isKnightPiece(pieceId, runtime.physicsRuntime.pieces);
        const isRook = isRookPiece(pieceId, runtime.physicsRuntime.pieces);
        const isBishop = isBishopPiece(pieceId, runtime.physicsRuntime.pieces);
        const hasCustomSpin =
          runtime.aimParametersRuntime.strikePointOverride !== null;
        beginAim(
          runtime.aimRuntime,
          pieceId,
          event.clientX,
          event.clientY,
          freezeCameraBasis(runtime.sceneRuntime.camera),
          true,
          true,
          isKnight,
          isRook,
          hasCustomSpin,
          isBishop,
        );
        refreshSoloRetryPowerReminder(runtime, pieceId);
        updateActionBar(runtime);
        const binding = runtime.physicsRuntime.pieces.get(pieceId);
        const mesh = runtime.sceneRuntime.pieceMeshes.get(pieceId);
        if (binding === undefined || mesh === undefined) {
          throw new Error(`${pieceId} 클래식 적용점 대상을 찾지 못했습니다.`);
        }
        setAimApplicationPoint(
          runtime.aimRuntime,
          resolveStrikeApplicationPoint(
            false,
            computeStrikeApplicationPoint(
              binding,
              mesh,
              runtime.aimParametersRuntime.tuningRuntime.settings
                .strikeHeightRatio,
            ),
            runtime.aimParametersRuntime.strikePointOverride,
          ),
        );
      },
      onAimCancel: () => {},
    },
    billiards: {
      cameraPolicy: {
        mode: "billiards",
        minPitchDegrees: CAM_PITCH_MIN,
        maxPitchDegrees: CAM_PITCH_MAX,
        usesSelectedTarget: true,
      },
      usesHitPoint: true,
      computeLaunchDirection: (runtime) => {
        if (runtime.preparedStrikeSolution === null) {
          throw new Error("당구식 발사 방향이 준비되지 않았습니다.");
        }
        return runtime.preparedStrikeSolution.direction.clone();
      },
      computeApplicationPoint: (runtime) => {
        if (runtime.preparedStrikeSolution === null) {
          throw new Error("당구식 실제 적용점이 준비되지 않았습니다.");
        }
        return runtime.preparedStrikeSolution.applicationPoint.clone();
      },
      onAimBegin: (runtime, pieceId) => {
        const isKnight = isKnightPiece(pieceId, runtime.physicsRuntime.pieces);
        const isRook = isRookPiece(pieceId, runtime.physicsRuntime.pieces);
        const isBishop = isBishopPiece(pieceId, runtime.physicsRuntime.pieces);
        const hasCustomSpin =
          runtime.aimParametersRuntime.strikePointOverride !== null;
        beginDirectedAim(
          runtime.aimRuntime,
          pieceId,
          getBilliardsHorizontalDirection(runtime),
          true,
          isKnight,
          isRook,
          hasCustomSpin,
          isBishop,
        );
        refreshSoloRetryPowerReminder(runtime, pieceId);
      },
      onAimCancel: (runtime) => {
        setAimPower(runtime.aimParametersRuntime, 0);
      },
    },
  };
}

/**
 * 모드 버튼의 pressed 상태를 현재 전략과 일치시킨다.
 */
function updateModeToggle(runtime: InputRuntime): void {
  for (const button of runtime.modeToggle.querySelectorAll("button")) {
    const active = button.dataset.mode === runtime.mode;
    button.setAttribute("aria-pressed", String(active));
    const chip = button.querySelector<HTMLElement>(".input-mode-chip");
    if (chip) chip.textContent = `${button.getAttribute("aria-label") ?? ""}${active ? " ✓" : ""}`;
  }
}

/**
 * 담돌받기 / 타점선택 앙션 바를 현재 상태로 보여준다.
 */
function updateActionBar(runtime: InputRuntime): void {
  const selectedPieceId = runtime.aimRuntime.selectedPieceId;
  const canSwap =
    selectedPieceId !== null &&
    Boolean(runtime.policy.canKingSwap?.(selectedPieceId));

  const selected =
    (runtime.mode === "billiards" || canSwap) &&
    selectedPieceId !== null;

  runtime.actionBar.hidden = !selected;
  for (const button of runtime.actionBar.querySelectorAll("button")) {
    if (button.dataset.action === "swap") {
      button.hidden = !canSwap;
      button.textContent = runtime.kingSwapMode ? uiText("cancelSwap") : uiText("swap");
      button.setAttribute("aria-pressed", String(runtime.kingSwapMode));
    } else if (button.dataset.action === "defend") {
      button.hidden = !canSwap || runtime.kingSwapMode;
      button.textContent = uiText("defend");
      button.setAttribute("aria-pressed", "false");
    } else {
      button.hidden = runtime.mode !== "billiards";
      const active =
        button.dataset.action === "strike"
          ? runtime.strikeMode
          : !runtime.strikeMode;
      button.setAttribute("aria-pressed", String(active));
    }
  }
}

/**
 * 타점 편집을 끝내되 말과 지정 타점을 유지한다. 조준 복귀 자체는 발사하지 않는다.
 */
function finishStrikePointEditing(runtime: InputRuntime): void {
  cancelInteraction(runtime, false);
  runtime.strikeMode = false;
  if (runtime.aimRuntime.selectedPieceId !== null) {
    try {
      refreshBilliardsPreview(runtime);
    } catch (error: unknown) {
      const reason = formatInteractionError(error);
      cancelInteraction(runtime, true);
      runtime.failureReason = reason;
      showAimError(runtime.aimParametersRuntime, reason);
    }
    // 타점 미리보기를 복원한 뒤 거리를 계산해 임시 최소 거리로 확대되는 것을 막는다.
    beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
  }
  updateActionBar(runtime);
}

/**
 * 선택한 기물 표면을 킭했을 때 첫 교차점을 반환한다.
 */
function raycastSelectedPieceSurface(
  runtime: InputRuntime,
  event: Pick<PointerEvent, "clientX" | "clientY">,
): Vector3 | null {
  const pieceId = runtime.aimRuntime.selectedPieceId;
  if (pieceId === null) {
    return null;
  }
  const mesh = runtime.sceneRuntime.pieceMeshes.get(pieceId);
  if (mesh === undefined) {
    return null;
  }
  const rect = runtime.sceneRuntime.renderer.domElement.getBoundingClientRect();
  runtime.pointerNdc.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  runtime.raycaster.setFromCamera(
    runtime.pointerNdc,
    runtime.sceneRuntime.camera,
  );
  const intersections = runtime.raycaster.intersectObject(mesh, false);
  return intersections[0]?.point.clone() ?? null;
}

/**
 * 모드 전환은 현재 상호작용을 완전히 정리한 뒤 대상 카메라 계약을 복원한다.
 */
export function switchInputMode(
  runtime: InputRuntime,
  mode: InputMode,
  persist = true,
): void {
  hidePieceHover(runtime);
  if (runtime.mode === mode) {
    return;
  }
  cancelInteraction(runtime, true);
  runtime.mode = mode;
  runtime.strategy = runtime.strategies[mode];
  runtime.failureReason = null;
  if (persist) window.localStorage.setItem(INPUT_MODE_STORAGE_KEY, mode);
  runtime.policy.onModeChanged(mode);
  updateModeToggle(runtime);
  updateActionBar(runtime);
  beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
}

/**
 * 킹 위치 교환 모드에서 3D 렌더 메시 또는 화면 좌표 최근접 기물을 찾는다.
 */
function findSwapTargetPiece(
  runtime: InputRuntime,
  event: PointerEvent,
): string | null {
  const directHit = raycastNearestPiece(runtime, event);
  if (directHit !== null && runtime.physicsRuntime.pieces.has(directHit)) {
    const binding = runtime.physicsRuntime.pieces.get(directHit);
    if (binding && binding.body.translation().y >= -1.0) {
      return directHit;
    }
  }
  const rect = runtime.sceneRuntime.renderer.domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const camera = runtime.sceneRuntime.camera;
  const worldPos = new Vector3();
  const projected = new Vector3();
  const candidates: ScreenSpacePieceCandidate[] = [];
  for (const [pieceId, binding] of runtime.physicsRuntime.pieces) {
    if (binding.body.translation().y < -1.0) {
      continue;
    }
    const mesh = runtime.sceneRuntime.pieceMeshes.get(pieceId);
    if (mesh === undefined || !mesh.visible) {
      continue;
    }
    mesh.getWorldPosition(worldPos);
    projected.copy(worldPos).project(camera);
    if (projected.z < -1 || projected.z > 1) {
      continue;
    }
    candidates.push({
      pieceId,
      clientX: rect.left + ((projected.x + 1) / 2) * rect.width,
      clientY: rect.top + ((1 - projected.y) / 2) * rect.height,
    });
  }
  return findNearestTouchPieceInScreenSpace(event, candidates);
}

/**
 * 빨간 점을 캡처 단계에서 먼저 판정하고 미히트는 기존 OrbitControls 흐름에 넘긴다.
 */
function handleCanvasPointerDown(
  runtime: InputRuntime,
  event: PointerEvent,
): void {
  if (event.button === 0 || isTouchPointerEvent(event)) showPieceHover(runtime, event);
  if (runtime.strikePanelPointerId !== null && runtime.strikePanelPointerId !== undefined) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (runtime.policy.isInputBlocked()) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (runtime.policy.isExternalAimActive()) {
    // AI 조준 중에는 선택만 무시하고 이벤트를 막지 않아 OrbitControls 공전은 계속 허용한다.
    return;
  }
  const canvas = runtime.sceneRuntime.renderer.domElement;
  const selectedId = runtime.aimRuntime.selectedPieceId;
  const isBilliardsTouch =
    runtime.mode === "billiards" &&
    isTouchPointerEvent(event);

  if (runtime.kingSwapMode) {
    if (runtime.activePointerId !== null) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const swapTargetId = findSwapTargetPiece(runtime, event);
    runtime.activePointerId = event.pointerId;
    runtime.activeCaptureElement = isBilliardsTouch ? null : canvas;
    runtime.gesture = {
      source: "billiards-canvas",
      startX: event.clientX,
      startY: event.clientY,
      maximumDistance: 0,
      candidatePieceId: swapTargetId,
      maxDragPixels: MAX_DRAG_PIXELS,
      mousePowerDistance: getMousePowerDistance(),
    };
    if (isBilliardsTouch) {
      runtime.orbitTouchPointerIds.add(event.pointerId);
    } else {
      canvas.setPointerCapture(event.pointerId);
    }
    return;
  }

  const selectedCanAim =
    selectedId !== null &&
    runtime.policy.canSelectPiece(selectedId);
  if (
    runtime.mode === "billiards" && runtime.strikeMode && selectedCanAim &&
    (event.pointerType !== "mouse" || event.button === 0) &&
    runtime.state !== "aiming" && runtime.state !== "charging" &&
    runtime.activePointerId === null && runtime.orbitTouchPointerIds.size === 0 &&
    runtime.cameraTransition === null && !runtime.policy.isCameraRotating() &&
    raycastNearestPiece(runtime, event) === selectedId
  ) {
    const point = raycastSelectedPieceSurface(runtime, event);
    if (point !== null) {
      event.preventDefault();
      event.stopImmediatePropagation();
      runtime.activePointerId = event.pointerId;
      runtime.activeCaptureElement = canvas;
      runtime.gesture = {
        source: "strike-surface",
        startX: event.clientX,
        startY: event.clientY,
        maximumDistance: 0,
        candidatePieceId: selectedId,
        maxDragPixels: MAX_DRAG_PIXELS,
        mousePowerDistance: getMousePowerDistance(),
      };
      runtime.strikeSurfacePending = null;
      runtime.sceneRuntime.controls.enabled = false;
      canvas.setPointerCapture(event.pointerId);
      applyStrikePointOverrideState(runtime, point);
      if (!refreshStrikePreviewOrFail(runtime)) return;
      playPieceClickSound();
      return;
    }
  }
  const touchRoute = isBilliardsTouch
    ? decideBilliardsTouchPointerRoute({
        hasSelectedPiece: selectedCanAim,
        strikeMode: runtime.strikeMode,
        redDotHit:
          selectedCanAim &&
          isRedDotHit(
            runtime.aimParametersRuntime,
            event.clientX,
            event.clientY,
            getRedDotHitRadiusPixels(event),
          ),
        activeInputPointer:
          runtime.activePointerId !== null,
        orbitTouchCount:
          runtime.orbitTouchPointerIds.size,
      })
    : null;
  if (
    touchRoute === "orbit" &&
    runtime.orbitTouchPointerIds.size > 0
  ) {
    // OrbitControls가 시작한 멀티터치에는 새 손가락도 그대로 넘기고 탭 후보만 폐기한다.
    runtime.orbitTouchPointerIds.add(event.pointerId);
    if (runtime.gesture?.source === "billiards-canvas") {
      runtime.gesture.candidatePieceId = null;
      runtime.gesture.maximumDistance =
        Number.POSITIVE_INFINITY;
    }
    return;
  }
  if (touchRoute === "blocked") {
    // 두 번째 터치는 발사만 취소하고, 카메라 공전이나 타점 편집을 시작하지 않는다.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (runtime.gesture?.source === "red-dot") cancelInteraction(runtime, false);
    return;
  }
  if (event.pointerType === "mouse" && event.button !== 0) {
    if (
      runtime.state === "aiming" ||
      runtime.state === "charging" ||
      runtime.activePointerId !== null
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      cancelInteraction(runtime, false);
    }
    return;
  }
  if (runtime.state === "aiming" || runtime.state === "charging") {
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelInteraction(runtime, false);
    return;
  }
  if (runtime.activePointerId !== null) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (
    runtime.cameraTransition !== null ||
    runtime.policy.isCameraRotating()
  ) {
    return;
  }

  const canCharge =
    runtime.mode === "billiards" &&
    selectedCanAim &&
    !runtime.strikeMode &&
    (touchRoute === "red-dot-aim" ||
      (!isBilliardsTouch &&
        isRedDotHit(
          runtime.aimParametersRuntime,
          event.clientX,
          event.clientY,
          getRedDotHitRadiusPixels(event),
        )));
  if (canCharge) {
    event.preventDefault();
    event.stopImmediatePropagation();
    runtime.sceneRuntime.controls.enabled = false;
    runtime.state = "charging";
    runtime.isPointerOverCancel = false;
    if (runtime.cancelControl) {
      runtime.cancelControl.hidden = false;
      runtime.cancelControl.classList.remove("is-hovered");
    }
    if (runtime.cancelFeedback) runtime.cancelFeedback.hidden = true;
    runtime.activePointerId = event.pointerId;
    runtime.activeCaptureElement = canvas;
    runtime.gesture = {
      source: "red-dot",
      startX: event.clientX,
      startY: event.clientY,
      maximumDistance: 0,
      candidatePieceId: selectedId,
      pointerType: event.pointerType,
      powerExponent: isTouchPointerEvent(event) ? 1 : MOUSE_POWER_EXPONENT,
      maxDragPixels: computeEffectiveMaxDragPixels(event, canvas.getBoundingClientRect().height, canvas.getBoundingClientRect().width),
      mousePowerDistance: getMousePowerDistance(),
    };
    setAimPower(runtime.aimParametersRuntime, 0);
    canvas.setPointerCapture(event.pointerId);
    return;
  }

  const nearestPieceId = raycastNearestPiece(runtime, event);
  let selectablePieceId =
    nearestPieceId !== null &&
    runtime.selectablePieceIds.has(nearestPieceId) &&
    runtime.policy.canSelectPiece(nearestPieceId)
      ? nearestPieceId
      : null;
  if (
    selectablePieceId === null &&
    runtime.mode === "billiards" &&
    isTouchPointerEvent(event)
  ) {
    selectablePieceId = findTouchFallbackPiece(runtime, event);
  }
  if (runtime.mode === "classic" && !runtime.kingSwapMode) {
    if (selectablePieceId === null) {
      // 빈 판은 기존 OrbitControls가 그대로 카메라 제스처로 처리한다.
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    runtime.sceneRuntime.controls.enabled = false;
    runtime.state = "aiming";
    runtime.isPointerOverCancel = false;
    if (runtime.cancelControl) {
      runtime.cancelControl.hidden = false;
      runtime.cancelControl.classList.remove("is-hovered");
    }
    if (runtime.cancelFeedback) runtime.cancelFeedback.hidden = true;
    runtime.activePointerId = event.pointerId;
    runtime.activeCaptureElement = canvas;
    runtime.gesture = {
      source: "classic-canvas",
      startX: event.clientX,
      startY: event.clientY,
      maximumDistance: 0,
      candidatePieceId: selectablePieceId,
      pointerType: event.pointerType,
      powerExponent: isTouchPointerEvent(event) ? 1 : MOUSE_POWER_EXPONENT,
      maxDragPixels: computeEffectiveMaxDragPixels(event, canvas.getBoundingClientRect().height, canvas.getBoundingClientRect().width),
      mousePowerDistance: getMousePowerDistance(),
    };
    canvas.setPointerCapture(event.pointerId);
    runtime.strategy.onAimBegin(runtime, selectablePieceId, event);
    playPieceClickSound();
    return;
  }

  runtime.activePointerId = event.pointerId;
  runtime.activeCaptureElement =
    isBilliardsTouch ? null : canvas;
  runtime.gesture = {
    source: "billiards-canvas",
    startX: event.clientX,
    startY: event.clientY,
    maximumDistance: 0,
    candidatePieceId: selectablePieceId,
    maxDragPixels: MAX_DRAG_PIXELS,
    mousePowerDistance: getMousePowerDistance(),
  };
  if (isBilliardsTouch) {
    // 카메라 터치는 OrbitControls가 pointer capture를 소유하도록 입력 런타임은 관찰만 한다.
    runtime.orbitTouchPointerIds.add(event.pointerId);
  } else {
    canvas.setPointerCapture(event.pointerId);
  }
}

/**
 * 활성 포인터 이동을 클래식 드래그, 카메라 탭 판정, 아래 방향 충전에만 반영한다.
 */
function handleCanvasPointerMove(
  runtime: InputRuntime,
  event: PointerEvent,
): void {
  if (runtime.activePointerId === null && event.pointerType !== "touch") showPieceHover(runtime, event);
  if (runtime.policy.isInputBlocked()) {
    event.preventDefault();
    if (runtime.activePointerId === event.pointerId) cancelInteraction(runtime, false);
    return;
  }
  const gesture = runtime.gesture;
  if (
    event.pointerId !== runtime.activePointerId ||
    gesture === null
  ) {
    return;
  }
  if (gesture.source === "strike-surface") {
    event.preventDefault();
    runtime.strikeSurfacePending = { clientX: event.clientX, clientY: event.clientY };
    return;
  }
  // 빨간 점은 아래로 당긴 거리만 센다. 한 번 기준을 넘기면 되돌려 약하게 쏠 수 있다.
  const dy = event.clientY - gesture.startY;
  const distance = gesture.source === "red-dot" ? dy : Math.hypot(event.clientX - gesture.startX, dy);
  gesture.maximumDistance = Math.max(gesture.maximumDistance, distance);
  if (gesture.maximumDistance > TAP_MAX_DISTANCE_PIXELS) hidePieceHover(runtime);
  if (gesture.source !== "billiards-canvas" && !isArmedPowerDrag(gesture)) {
    event.preventDefault();
    return;
  }
  if (gesture.source === "classic-canvas") {
    event.preventDefault();
    const overCancel = isPointerOverElement(
      runtime.cancelControl,
      event.clientX,
      event.clientY,
    );
    const outsideRelease = !overCancel && !isInsideAimReleaseArea(runtime, event);
    if (runtime.cancelControlHint) {
      const copy = inputCancelCopy();
      const hint = outsideRelease ? copy.outsideHint
        : isCoarsePointerEnvironment() ? copy.cancelHintMobile : copy.cancelHintDesktop;
      if (runtime.cancelControlHint.textContent !== hint) runtime.cancelControlHint.textContent = hint;
    }
    runtime.isPointerOverCancel = overCancel;
    runtime.sceneRuntime.renderer.domElement.classList?.toggle("is-outside-aim-release", outsideRelease);
    runtime.cancelControl?.classList.toggle("is-hovered", overCancel || outsideRelease);
    // Preview and release share a 4 CSS pixel tolerance, narrowed for short pulls (about 9°).
    const straight = Math.abs(event.clientX - gesture.startX) <= Math.min(4, dy * .16) &&
      gesture.candidatePieceId !== null && runtime.policy.canStraightenOpeningPull?.(gesture.candidatePieceId);
    updateAimPointer(
      runtime.aimRuntime,
      straight ? gesture.startX : event.clientX,
      event.clientY,
      gesture.maxDragPixels,
      gesture.powerExponent ?? 1,
      gesture.pointerType === "mouse" ? gesture.mousePowerDistance : undefined,
      updateReachability(runtime, event),
    );
  } else if (gesture.source === "red-dot") {
    event.preventDefault();
    const overCancel = isPointerOverElement(
      runtime.cancelControl,
      event.clientX,
      event.clientY,
    );
    runtime.isPointerOverCancel = overCancel;
    runtime.cancelControl?.classList.toggle("is-hovered", overCancel);
    const selectedPieceId = runtime.aimRuntime.selectedPieceId;
    const isRook =
      selectedPieceId !== null &&
      isRookPiece(selectedPieceId, runtime.physicsRuntime.pieces);
    const hasCustomSpin =
      runtime.aimParametersRuntime.strikePointOverride !== null;
    const maxPower = getAimMaxPower({
      isRook,
      isBishop: selectedPieceId !== null && isBishopPiece(selectedPieceId, runtime.physicsRuntime.pieces),
      hasCustomSpin,
    });
    setAimPower(
      runtime.aimParametersRuntime,
      computeRedDotPullPower(
        gesture.startY,
        event.clientY,
        gesture.maxDragPixels,
        maxPower,
        gesture.powerExponent ?? 1,
        updateReachability(runtime, event),
      ),
      maxPower,
    );
    const solution = runtime.preparedStrikeSolution;
    if (solution !== null) {
      updateDirectedAim(
        runtime.aimRuntime,
        solution.direction,
        runtime.aimParametersRuntime.normalizedPower,
      );
    }
  }
}

/**
 * 충전 release는 캔버스와 취소 버튼 위 조준 HUD에서 발사하고 나머지는 탭 선택으로 끝낸다.
 */
function handleCanvasPointerUp(
  runtime: InputRuntime,
  event: PointerEvent,
): void {
  if (isTouchPointerEvent(event)) hidePieceHover(runtime);
  if (
    isTouchPointerEvent(event) &&
    runtime.orbitTouchPointerIds.delete(event.pointerId) &&
    event.pointerId !== runtime.activePointerId
  ) {
    // 보조 카메라 손가락은 OrbitControls만 마무리하고 입력 탭 판정에는 참여하지 않는다.
    return;
  }
  if (runtime.gesture?.source === "strike-surface" &&
      event.pointerId === runtime.activePointerId) {
    event.preventDefault();
    if (!isStrikeSurfaceDragValid(runtime)) {
      endStrikeSurfaceDragLocal(runtime);
      return;
    }
    if (containsClientPoint(runtime.sceneRuntime.renderer.domElement, event)) {
      applyStrikeSurfacePoint(runtime, event);
    }
    if (!refreshStrikePreviewOrFail(runtime)) return;
    cancelInteraction(runtime, false);
    refreshBilliardsPreview(runtime);
    return;
  }
  if (runtime.policy.isInputBlocked()) {
    event.preventDefault();
    if (runtime.activePointerId === event.pointerId) cancelInteraction(runtime, false);
    return;
  }
  const gesture = runtime.gesture;
  if (
    event.pointerId !== runtime.activePointerId ||
    gesture === null || runtime.state === "launch"
  ) {
    return;
  }
  if (gesture.mousePowerDistance !== getMousePowerDistance()) {
    cancelInteraction(runtime, false);
    return;
  }
  if (
    isPointerOverElement(
      runtime.cancelControl,
      event.clientX,
      event.clientY,
    )
  ) {
    event.preventDefault();
    if (gesture.source === "classic-canvas" || gesture.source === "red-dot") reportInputIssue(runtime, "cancelled");
    cancelInteraction(runtime, false);
    return;
  }
  // 캔버스 아래에 배치된 세기·피치·고도와 그 여백도 진행 중인 발사의 release 영역이다.
  // 취소 버튼은 위에서 먼저 처리하고, HUD 옆 배너나 화면 밖까지 영역을 넓히지 않는다.
  if (!isInsideAimReleaseArea(runtime, event)) {
    if (isArmedPowerDrag(gesture)) reportInputIssue(runtime, "interrupted");
    cancelInteraction(runtime, false);
    if (gesture.source === "classic-canvas" && runtime.cancelFeedback) {
      runtime.cancelFeedback.hidden = false;
      window.setTimeout(() => {
        if (runtime.cancelFeedback) runtime.cancelFeedback.hidden = true;
      }, 1400);
    }
    return;
  }
  if (gesture.source === "classic-canvas" || gesture.source === "red-dot") {
    // 마지막 move가 생략돼도 같은 기준으로 놓은 위치의 조준과 세기를 한 번만 계산한다.
    handleCanvasPointerMove(runtime, event);
  }
  if (gesture.source === "red-dot") {
    if (
      isArmedPowerDrag(gesture) &&
      shouldLaunchRedDotPull(
        runtime.aimParametersRuntime.normalizedPower,
      )
    ) {
      try {
        // 마지막 키 적분 뒤 카메라에서 다시 계산해 포인터다운 때가 아닌 릴리스 순간 방향을 발사 요청에 넣는다.
        refreshBilliardsPreview(runtime);
      } catch (error: unknown) {
        const reason = formatInteractionError(error);
        reportInputIssue(runtime, "error");
        cancelInteraction(runtime, false);
        runtime.failureReason = reason;
        showAimError(runtime.aimParametersRuntime, reason);
        return;
      }
      commitActiveLaunch(runtime);
    } else {
      if (isArmedPowerDrag(gesture)) reportInputIssue(runtime, "weak");
      cancelInteraction(runtime, false);
    }
    return;
  }
  if (gesture.source === "classic-canvas") {
    if (isArmedPowerDrag(gesture)) commitActiveLaunch(runtime);
    else cancelInteraction(runtime, false);
    return;
  }

  const tapped =
    gesture.maximumDistance <= TAP_MAX_DISTANCE_PIXELS;
  const candidatePieceId = gesture.candidatePieceId;

  if (runtime.kingSwapMode) {
    if (tapped) {
      const selectedKingId = runtime.aimRuntime.selectedPieceId;
      if (
        candidatePieceId !== null &&
        selectedKingId !== null &&
        candidatePieceId !== selectedKingId
      ) {
        runtime.kingSwapMode = false;
        runtime.kingSwapBanner.hidden = true;
        cancelInteraction(runtime, true);
        runtime.policy.onKingSwap?.(selectedKingId, candidatePieceId);
        return;
      } else {
        runtime.kingSwapMode = false;
        runtime.kingSwapBanner.hidden = true;
        updateActionBar(runtime);
        cancelInteraction(runtime, false);
        return;
      }
    } else {
      cancelInteraction(runtime, false);
      return;
    }
  }

  if (
    tapped &&
    runtime.strikeMode &&
    candidatePieceId !== runtime.aimRuntime.selectedPieceId
  ) {
    // 편집 중 다른 말도 첫 탭은 적용만 한다. 다음 입력부터 선택·발사가 가능하다.
    finishStrikePointEditing(runtime);
    return;
  }

  if (tapped && candidatePieceId !== null) {
    playPieceClickSound();
  }
  if (
    tapped &&
    runtime.strikeMode &&
    candidatePieceId === runtime.aimRuntime.selectedPieceId
  ) {
    const point = raycastSelectedPieceSurface(runtime, event);
    if (point !== null) {
      applyStrikePointOverrideState(runtime, point);
      if (!refreshStrikePreviewOrFail(runtime)) return;
    }
    cancelInteraction(runtime, false);
    refreshBilliardsPreview(runtime);
    return;
  }
  cancelInteraction(runtime, false);
  if (tapped) {
    selectPiece(runtime, candidatePieceId);
  }
}

/**
 * 실제 시간 각속도를 구면 theta와 phi에 직접 한 번 적분해 프레임률별 damping 오차를 없앤다.
 */
function integrateKeyboardCamera(
  runtime: InputRuntime,
  wallDeltaSeconds: number,
): void {
  // A power drag keeps its camera basis fixed until release.
  if (
    wallDeltaSeconds <= 0 ||
    runtime.gesture?.source === "classic-canvas" ||
    runtime.gesture?.source === "red-dot" ||
    runtime.heldCameraKeys.size === 0 ||
    runtime.cameraTransition !== null ||
    runtime.policy.isCameraRotating() ||
    runtime.policy.isInputBlocked()
  ) {
    return;
  }
  const left =
    runtime.heldCameraKeys.has("KeyA") ? 1 : 0;
  const right =
    runtime.heldCameraKeys.has("KeyD") ? 1 : 0;
  const raise =
    runtime.mode === "billiards" &&
    runtime.heldCameraKeys.has("KeyW")
      ? 1
      : 0;
  const lower =
    runtime.mode === "billiards" &&
    runtime.heldCameraKeys.has("KeyS")
      ? 1
      : 0;
  const rate = MathUtils.degToRad(
    runtime.aimParametersRuntime.tuningRuntime.settings
      .cameraKeyDegreesPerSecond,
  );
  const controls = runtime.sceneRuntime.controls;
  const spherical = new Spherical().setFromVector3(
    runtime.sceneRuntime.camera.position
      .clone()
      .sub(controls.target),
  );
  spherical.theta += (left - right) * rate * wallDeltaSeconds;
  spherical.phi += (lower - raise) * rate * wallDeltaSeconds;
  spherical.phi = MathUtils.clamp(
    spherical.phi,
    controls.minPolarAngle,
    controls.maxPolarAngle,
  );
  controls.enableDamping = false;
  runtime.sceneRuntime.camera.position
    .setFromSpherical(spherical)
    .add(controls.target);
  runtime.sceneRuntime.camera.lookAt(controls.target);
  controls.update();
}

/**
 * 모드 버튼과 캔버스 이벤트를 하나의 공유 포인터·키 상태 기계에 연결한다.
 */
export function createInputRuntime(
  sceneRuntime: SceneRuntime,
  physicsRuntime: PhysicsRuntime,
  aimRuntime: AimRuntime,
  aimParametersRuntime: AimParametersRuntime,
  policy: InputPolicy,
): InputRuntime {
  const strategies = createStrategies();
  const storedMode = window.localStorage.getItem(
    INPUT_MODE_STORAGE_KEY,
  );
  const initialMode: InputMode =
    storedMode === "classic" || storedMode === "billiards"
      ? storedMode
      : "classic";
  const modeToggle = document.createElement("div");
  modeToggle.className = "input-mode-toggle";
  modeToggle.setAttribute("role", "group");
  modeToggle.setAttribute("aria-label", uiText("controls"));

  const modeButtons: Record<InputMode, HTMLButtonElement> = {
    billiards: document.createElement("button"),
    classic: document.createElement("button"),
  };

  modeButtons.billiards.type = "button";
  modeButtons.billiards.dataset.mode = "billiards";
  modeButtons.classic.type = "button";
  modeButtons.classic.dataset.mode = "classic";
  for (const button of Object.values(modeButtons)) {
    const chip = document.createElement("span");
    chip.className = "input-mode-chip";
    chip.setAttribute("aria-hidden", "true");
    button.appendChild(chip);
  }
  modeToggle.append(modeButtons.billiards, modeButtons.classic);

  const updateToggleLabels = () => {
    modeButtons.billiards.setAttribute("aria-label", I18nManager.t("ingame.billiards_mode"));
    modeButtons.classic.setAttribute("aria-label", I18nManager.t("ingame.classic_mode"));
    for (const button of Object.values(modeButtons)) {
      const chip = button.querySelector<HTMLElement>(".input-mode-chip");
      if (chip) chip.textContent = `${button.getAttribute("aria-label") ?? ""}${button.getAttribute("aria-pressed") === "true" ? " ✓" : ""}`;
    }
  };
  updateToggleLabels();
  sceneRuntime.renderer.domElement.parentElement?.append(modeToggle);

  const actionBar = document.createElement("div");
  actionBar.className = "strike-action-bar";
  actionBar.setAttribute("role", "group");
  actionBar.setAttribute("aria-label", uiText("actions"));
  actionBar.hidden = true;

  const actionButtons: Record<string, HTMLButtonElement> = {
    launch: document.createElement("button"),
    strike: document.createElement("button"),
    swap: document.createElement("button"),
    defend: document.createElement("button"),
  };

  actionButtons.launch.type = "button";
  actionButtons.launch.dataset.action = "launch";
  actionButtons.strike.type = "button";
  actionButtons.strike.dataset.action = "strike";
  actionButtons.swap.type = "button";
  actionButtons.swap.dataset.action = "swap";
  actionButtons.swap.hidden = true;
  actionButtons.defend.type = "button";
  actionButtons.defend.dataset.action = "defend";
  actionButtons.defend.hidden = true;
  actionBar.append(
    actionButtons.launch,
    actionButtons.strike,
    actionButtons.swap,
    actionButtons.defend,
  );

  const updateActionBarLabels = () => {
    actionButtons.launch.textContent = I18nManager.t("ingame.launch");
    actionButtons.strike.textContent = I18nManager.t("ingame.strike_select");
    actionButtons.swap.textContent = uiText("swap");
    actionButtons.defend.textContent = uiText("defend");
  };
  updateActionBarLabels();
  sceneRuntime.renderer.domElement.parentElement?.append(actionBar);

  const cancelControl = document.createElement("div");
  cancelControl.className = "classic-cancel-control";
  cancelControl.hidden = true;

  const cancelControlBtn = document.createElement("button");
  cancelControlBtn.type = "button";
  cancelControlBtn.className = "classic-cancel-btn";

  const cancelControlTitle = document.createElement("span");
  cancelControlTitle.className = "classic-cancel-title";

  const cancelControlHint = document.createElement("span");
  cancelControlHint.className = "classic-cancel-hint";

  cancelControlBtn.append(cancelControlTitle, cancelControlHint);
  cancelControl.append(cancelControlBtn);
  const cancelFeedback = document.createElement("div");
  cancelFeedback.className = "classic-cancel-feedback";
  cancelFeedback.setAttribute("role", "status");
  cancelFeedback.hidden = true;
  const reachabilityFeedback = document.createElement("div");
  reachabilityFeedback.className = "aim-reachability-feedback";
  reachabilityFeedback.setAttribute("role", "status");
  reachabilityFeedback.hidden = true;

  const updateCancelControlLabels = () => {
    const isCoarse = isCoarsePointerEnvironment();
    const copy = inputCancelCopy();
    cancelControlTitle.textContent = copy.cancelTitle;
    cancelControlHint.textContent = isCoarse
      ? copy.cancelHintMobile
      : copy.cancelHintDesktop;
    cancelControl.setAttribute("aria-label", copy.cancelTitle);
    cancelFeedback.textContent = copy.cancelledOutside;
  };
  updateCancelControlLabels();

  I18nManager.subscribe(() => {
    modeToggle.setAttribute("aria-label", uiText("controls"));
    actionBar.setAttribute("aria-label", uiText("actions"));
    sceneRuntime.renderer.domElement.setAttribute("aria-label", uiText("board"));
    updateToggleLabels();
    updateActionBarLabels();
    updateCancelControlLabels();
    refreshSoloRetryPowerReminder(runtime, runtime.aimRuntime.selectedPieceId);
    runtime.pieceHover.refreshLanguage();
    updateModeToggle(runtime);
  });
  const overlayContainer =
    sceneRuntime.renderer.domElement.parentElement;
  if (overlayContainer === null) {
    throw new Error("타점 패널을 붙일 게임 컨테이너가 없습니다.");
  }
  overlayContainer.append(cancelControl, cancelFeedback, reachabilityFeedback);
  const pieceHover = createPieceHover(overlayContainer);
  const strikePointPanel =
    createStrikePointPanel(overlayContainer);
  const kingSwapBanner = document.createElement("div");
  kingSwapBanner.className = "king-swap-banner";
  kingSwapBanner.textContent = uiText("swapHint");
  kingSwapBanner.hidden = true;
  overlayContainer.append(kingSwapBanner);
  const runtime: InputRuntime = {
    sceneRuntime,
    physicsRuntime,
    aimRuntime,
    aimParametersRuntime,
    policy,
    pieceHover,
    pieceOutlineEnabled: new URLSearchParams(window.location.search).get("pieceOutline") !== "off",
    hoveredPieceId: null,
    soloRetryPowerReminder: null,
    strategies,
    strategy: strategies[initialMode],
    mode: initialMode,
    raycaster: new Raycaster(),
    pointerNdc: new Vector2(),
    selectablePieceIds: new Set(physicsRuntime.pieces.keys()),
    state: "idle",
    activePointerId: null,
    activeCaptureElement: null,
    gesture: null,
    strikeSurfacePending: null,
    orbitTouchPointerIds: new Set(),
    cameraTransition: null,
    preparedStrikeSolution: null,
    lastValidAzimuth: sceneRuntime.controls.getAzimuthalAngle(),
    heldCameraKeys: new Set(),
    lastUpdateTime: null,
    hiddenPieceIds: new Set(),
    failureReason: null,
    adaptiveCloseDistance: null,
    modeToggle,
    actionBar,
    strikeMode: false,
    strikePointPanel,
    strikePanelPointerId: null,
    strikePanelPieceId: null,
    strikePanelPending: null,
    kingSwapMode: false,
    kingSwapBanner,
    cancelControl,
    cancelControlTitle,
    cancelControlHint,
    cancelFeedback,
    reachabilityFeedback,
    isPointerOverCancel: false,
  };

  const handleCancelControlEvent = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    if (
      runtime.state === "aiming" ||
      runtime.state === "charging" ||
      runtime.activePointerId !== null
    ) {
      if (runtime.gesture?.source === "classic-canvas" || runtime.gesture?.source === "red-dot") reportInputIssue(runtime, "cancelled");
      cancelInteraction(runtime, false);
    }
  };
  cancelControl.addEventListener("pointerdown", handleCancelControlEvent);
  cancelControl.addEventListener("click", handleCancelControlEvent);

  for (const eventName of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
  ]) {
    strikePointPanel.root.addEventListener(eventName, (event) => {
      event.stopPropagation();
    });
  }
  strikePointPanel.canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (runtime.strikePanelPointerId !== null || runtime.activePointerId !== null) return;
    let pieceId = runtime.aimRuntime.selectedPieceId;
    if (pieceId === null) {
      const firstWhite = [...runtime.physicsRuntime.pieces.values()].find(
        (binding) => binding.instance.side === "white",
      );
      if (firstWhite !== undefined) {
        pieceId = firstWhite.instance.id;
        selectAimPiece(runtime.aimRuntime, pieceId);
        refreshSoloRetryPowerReminder(runtime, pieceId);
      }
    }
    runtime.strikePanelPieceId = pieceId;
    if (!isStrikePanelDragValid(runtime)) {
      endStrikePanelDrag(runtime);
      return;
    }
    if (!applyStrikePanelPoint(runtime, event.clientX, event.clientY)) {
      endStrikePanelDrag(runtime);
      return;
    }
    strikePointPanel.canvas.setPointerCapture(event.pointerId);
    runtime.strikePanelPointerId = event.pointerId;
    if (runtime.mode === "billiards" && !refreshStrikePreviewOrFail(runtime)) return;
    playPieceClickSound();
  });
  strikePointPanel.canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== runtime.strikePanelPointerId) return;
    runtime.strikePanelPending = { clientX: event.clientX, clientY: event.clientY };
  });
  strikePointPanel.canvas.addEventListener("pointerup", (event) => {
    if (event.pointerId !== runtime.strikePanelPointerId) return;
    if (isStrikePanelDragValid(runtime) &&
        applyStrikePanelPoint(runtime, event.clientX, event.clientY, 0)) {
      refreshStrikePreviewOrFail(runtime);
    }
    endStrikePanelDrag(runtime);
  });
  for (const eventName of ["pointercancel", "lostpointercapture"] as const) {
    strikePointPanel.canvas.addEventListener(eventName, (event) => {
      if (event.pointerId === runtime.strikePanelPointerId) endStrikePanelDrag(runtime);
    });
  }
  strikePointPanel.resetButton.addEventListener("click", () => {
    endStrikeSurfaceDragLocal(runtime);
    endStrikePanelDrag(runtime);
    clearStrikePointOverride(runtime.aimParametersRuntime);
    if (runtime.aimRuntime.activeAim !== null) {
      runtime.aimRuntime.activeAim.hasCustomSpin = false;
    }
    if (runtime.aimRuntime.selectedPieceId === null) {
      return;
    }
    try {
      refreshBilliardsPreview(runtime);
    } catch (error: unknown) {
      const reason = formatInteractionError(error);
      cancelInteraction(runtime, true);
      runtime.failureReason = reason;
      showAimError(runtime.aimParametersRuntime, reason);
    }
  });

  for (const button of modeToggle.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      const mode = button.dataset.mode;
      if (mode === "classic" || mode === "billiards") {
        switchInputMode(runtime, mode);
      }
    });
  }
  updateActionBar(runtime);
  for (const button of actionBar.querySelectorAll("button")) {
    button.addEventListener("click", () => {
      if (runtime.gesture?.source === "strike-surface") cancelInteraction(runtime, false);
      const action = button.dataset.action;
      if (action === "swap") {
        const selectedId = runtime.aimRuntime.selectedPieceId;
        if (selectedId !== null) {
          runtime.kingSwapMode = !runtime.kingSwapMode;
          runtime.kingSwapBanner.hidden = !runtime.kingSwapMode;
          updateActionBar(runtime);
        }
        return;
      }
      if (action === "defend") {
        const selectedId = runtime.aimRuntime.selectedPieceId;
        if (selectedId !== null) {
          runtime.policy.onKingDefense?.(selectedId);
        }
        return;
      }
      if (runtime.mode !== "billiards") {
        // 클래식은 즉시 드래그 전용이라 숨은 동작 버튼을 강제로 눌러도 타점 모드에 들어가지 않는다.
        runtime.strikeMode = false;
        return;
      }
      if (action === "strike") {
        runtime.strikeMode = true;
        if (runtime.aimRuntime.selectedPieceId !== null) {
          beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
        }
      } else if (action === "launch") {
        finishStrikePointEditing(runtime);
        return;
      }
      updateActionBar(runtime);
    });
  }
  bindBoardPointerEvents(runtime);

  window.addEventListener("keydown", (event) => {
    if (isTextInputTarget(event.target)) {
      return;
    }
    if (runtime.policy.isInputBlocked()) {
      if (
        event.code === "Escape" ||
        CAMERA_KEY_CODES.has(event.code)
      ) {
        event.preventDefault();
      }
      runtime.heldCameraKeys.clear();
      return;
    }
    if (event.code === "Escape") {
      cancelInteraction(runtime, false);
      return;
    }
    if (!CAMERA_KEY_CODES.has(event.code)) {
      return;
    }
    if (
      runtime.mode === "classic" &&
      (event.code === "KeyW" || event.code === "KeyS")
    ) {
      return;
    }
    runtime.heldCameraKeys.add(event.code);
    event.preventDefault();
  });
  window.addEventListener("keyup", (event) => {
    runtime.heldCameraKeys.delete(event.code);
  });
  window.addEventListener("blur", () =>
    cancelInputInteraction(runtime, true),
  );
  window.addEventListener("resize", () => {
    if (runtime.activePointerId !== null) cancelInputInteraction(runtime, false);
  });
  subscribeMousePowerDistance(() => {
    if (runtime.activePointerId !== null) cancelInputInteraction(runtime, false);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      cancelInputInteraction(runtime, true);
      runtime.lastUpdateTime = null;
    }
  });
  sceneRuntime.onCameraFitChanged = resized => handleCameraFitChanged(runtime, resized);
  updateModeToggle(runtime);
  policy.onModeChanged(initialMode);
  beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
  return runtime;
}

function bindBoardPointerEvents(runtime: InputRuntime): void {
  const canvas = runtime.sceneRuntime.renderer.domElement;
  // Android WebView can start text selection on a long press even with
  // touch-action:none. The board uses Pointer Events for both aim and orbit.
  canvas.addEventListener("touchstart", (event) => {
    if (event.cancelable) event.preventDefault();
  }, { passive: false });
  canvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (runtime.gesture?.pointerType === "touch") return;
    if (
      runtime.state === "aiming" ||
      runtime.state === "charging" ||
      runtime.activePointerId !== null
    ) {
      cancelInteraction(runtime, false);
    }
  });
  canvas.addEventListener(
    "pointerdown",
    (event) => handleCanvasPointerDown(runtime, event),
    { capture: true },
  );
  canvas.addEventListener("pointermove", (event) =>
    handleCanvasPointerMove(runtime, event),
  );
  canvas.addEventListener("pointerup", (event) =>
    handleCanvasPointerUp(runtime, event),
  );
  canvas.addEventListener("pointerleave", () => hidePieceHover(runtime));
  const cancelPointer = (event?: PointerEvent): void => {
    if (
      event !== undefined &&
      isTouchPointerEvent(event)
    ) {
      runtime.orbitTouchPointerIds.delete(event.pointerId);
    }
    if (
      runtime.activePointerId !== null &&
      (event === undefined ||
        event.pointerId === runtime.activePointerId)
    ) {
      if (runtime.gesture?.source === "classic-canvas" || runtime.gesture?.source === "red-dot") reportInputIssue(runtime, "interrupted");
      cancelInteraction(runtime, false);
    }
  };
  canvas.addEventListener("pointercancel", cancelPointer);
  canvas.addEventListener("lostpointercapture", cancelPointer);
  window.addEventListener("touchcancel", (event) => {
    // pointercancel identifies the lost finger. Fall back only if all touches ended.
    if (event.touches.length === 0 && runtime.gesture?.pointerType === "touch") cancelPointer();
  });
}

/**
 * 카메라 복원과 실제 시간 키 적분 뒤 선택 상태의 점·화살표를 매 프레임 갱신한다.
 */
export function updateInputRuntime(
  runtime: InputRuntime,
  now: number,
): void {
  if (runtime.hoveredPieceId != null) {
    const hoveredMesh = runtime.sceneRuntime.pieceMeshes.get(runtime.hoveredPieceId);
    const holdingPiece = runtime.gesture?.candidatePieceId === runtime.hoveredPieceId &&
      runtime.gesture.maximumDistance <= TAP_MAX_DISTANCE_PIXELS;
    if (!runtime.policy.isPieceHoverEnabled?.() || !runtime.pieceOutlineEnabled || runtime.policy.isInputBlocked() ||
        runtime.policy.isExternalAimActive() || (runtime.aimRuntime.selectedPieceId !== null && !holdingPiece) ||
        runtime.cameraTransition !== null || runtime.heldCameraKeys.size > 0 ||
        !hoveredMesh?.visible || !runtime.physicsRuntime.pieces.has(runtime.hoveredPieceId)) {
      hidePieceHover(runtime);
    } else {
      runtime.pieceHover.update(runtime.sceneRuntime.camera, runtime.sceneRuntime.renderer.domElement);
    }
  }
  const wallDeltaSeconds =
    runtime.lastUpdateTime === null
      ? 0
      : Math.max((now - runtime.lastUpdateTime) / 1000, 0);
  runtime.lastUpdateTime = now;

  if (runtime.gesture?.source === "strike-surface" && !isStrikeSurfaceDragValid(runtime)) {
    endStrikeSurfaceDragLocal(runtime);
  }
  const powerDragging = runtime.gesture?.source === "classic-canvas" || runtime.gesture?.source === "red-dot";
  const transition = powerDragging ? null : runtime.cameraTransition;
  if (transition !== null) {
    const progress = Math.min(
      Math.max(0, (now - transition.startedAt) /
        1000 /
        CAMERA_TARGET_TRANSITION_SECONDS),
      1,
    );
    const eased = progress * progress * (3 - 2 * progress);
    runtime.sceneRuntime.controls.target.lerpVectors(
      transition.fromTarget,
      transition.toTarget,
      eased,
    );
    const spherical = new Spherical(
      MathUtils.lerp(
        transition.fromSpherical.radius,
        transition.toSpherical.radius,
        eased,
      ),
      MathUtils.lerp(
        transition.fromSpherical.phi,
        transition.toSpherical.phi,
        eased,
      ),
      MathUtils.lerp(
        transition.fromSpherical.theta,
        transition.toSpherical.theta,
        eased,
      ),
    );
    runtime.sceneRuntime.camera.position
      .setFromSpherical(spherical)
      .add(runtime.sceneRuntime.controls.target);
    runtime.sceneRuntime.camera.lookAt(
      runtime.sceneRuntime.controls.target,
    );
    const camera = runtime.sceneRuntime.camera;
    const viewport = runtime.sceneRuntime.renderer.domElement.getBoundingClientRect();
    const offset = MathUtils.lerp(transition.fromProjectionOffset ?? 0, transition.toProjectionOffset ?? 0, eased);
    if (Math.abs(offset) > 1e-8 && viewport.width > 0 && viewport.height > 0) {
      camera.setViewOffset(viewport.width, viewport.height, 0, offset * viewport.height, viewport.width, viewport.height);
    } else camera.clearViewOffset();
    if (progress >= 1) {
      runtime.sceneRuntime.controls.minDistance =
        transition.minDistance;
      runtime.sceneRuntime.controls.maxDistance =
        transition.maxDistance;
      runtime.sceneRuntime.controls.minPolarAngle =
        transition.minPolarAngle;
      runtime.sceneRuntime.controls.maxPolarAngle =
        transition.maxPolarAngle;
      runtime.cameraTransition = null;
      centerBoardProjection(runtime.sceneRuntime);
    }
  }

  const externalAimActive =
    runtime.policy.isExternalAimActive();
  const selectedId = runtime.aimRuntime.selectedPieceId;
  if (selectedId !== null && !externalAimActive) {
    const binding = runtime.physicsRuntime.pieces.get(selectedId);
    if (
      binding === undefined ||
      !binding.body.isSleeping() ||
      !runtime.policy.canSelectPiece(selectedId)
    ) {
      cancelInteraction(runtime, true);
      if (runtime.mode === "billiards") {
        beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
      }
      return;
    }
  }

  if (runtime.gesture?.source !== "strike-surface") {
    integrateKeyboardCamera(runtime, wallDeltaSeconds);
  }
  const controls = runtime.sceneRuntime.controls;
  const aimingWithCamera =
    runtime.mode === "billiards" &&
    runtime.aimRuntime.selectedPieceId !== null &&
    !externalAimActive;
  controls.enableDamping = !aimingWithCamera;
  controls.enabled =
    runtime.gesture?.source !== "strike-surface" &&
    runtime.cameraTransition === null &&
    runtime.state !== "charging" &&
    runtime.state !== "aiming" &&
    !runtime.policy.isCameraRotating() &&
    !runtime.policy.isInputBlocked();
  if (runtime.strikePanelPointerId !== null) {
    if (!isStrikePanelDragValid(runtime)) {
      endStrikePanelDrag(runtime);
    } else if (runtime.strikePanelPending !== null) {
      const pending = runtime.strikePanelPending;
      runtime.strikePanelPending = null;
      try {
        applyStrikePanelPoint(runtime, pending.clientX, pending.clientY, 0);
      } catch (error: unknown) {
        endStrikePanelDrag(runtime);
        runtime.failureReason = formatInteractionError(error);
        showAimError(runtime.aimParametersRuntime, runtime.failureReason);
      }
    }
  }
  if (runtime.gesture?.source === "strike-surface" && runtime.strikeSurfacePending !== null) {
    const pending = runtime.strikeSurfacePending;
    runtime.strikeSurfacePending = null;
    try {
      applyStrikeSurfacePoint(runtime, pending);
    } catch (error: unknown) {
      cancelInteraction(runtime, false);
      runtime.failureReason = formatInteractionError(error);
      showAimError(runtime.aimParametersRuntime, runtime.failureReason);
    }
  }
  if (aimingWithCamera) {
    try {
      refreshBilliardsPreview(runtime);
      if (!powerDragging && runtime.gesture?.source !== "strike-surface") updateAdaptiveCloseDistance(runtime);
      runtime.state =
        runtime.state === "charging"
          ? "charging"
          : "selected-preview";
    } catch (error: unknown) {
      const reason = formatInteractionError(error);
      cancelInteraction(runtime, true);
      beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
      runtime.failureReason = reason;
      showAimError(runtime.aimParametersRuntime, reason);
    }
  }

  const panelSelectedId = runtime.aimRuntime.selectedPieceId;
  const panelMesh =
    panelSelectedId === null
      ? null
      : (runtime.sceneRuntime.pieceMeshes.get(panelSelectedId) ??
        null);
  const panelCameraDirection = new Vector3();
  runtime.sceneRuntime.camera.getWorldDirection(
    panelCameraDirection,
  );
  updateStrikePointPanel(
    runtime.strikePointPanel,
    runtime.sceneRuntime.renderer,
    panelCameraDirection,
    panelSelectedId,
    panelMesh,
    runtime.mode === "billiards" &&
      runtime.strikeMode &&
      panelSelectedId !== null &&
      !externalAimActive,
    runtime.mode === "billiards"
      ? (runtime.aimParametersRuntime.strikePointOverride ??
        runtime.aimParametersRuntime.currentSolution
          ?.applicationPoint ??
        null)
      : null,
    now,
  );
}

/**
 * 턴 카메라와 입력 카메라 전환이 겹치지 않도록 외부 루프에 잠금 상태를 알린다.
 */
export function isInputCameraTransitioning(
  runtime: InputRuntime,
): boolean {
  return runtime.cameraTransition !== null;
}

/**
 * 제거된 말은 선택 목록과 가림 목록에서 빼고 선택 중이면 공통 취소 경로를 탄다.
 */
export function handleInputPieceRemoved(
  runtime: InputRuntime,
  pieceId: string,
): void {
  if (runtime.hoveredPieceId === pieceId) hidePieceHover(runtime);
  const wasSelected =
    runtime.aimRuntime.selectedPieceId === pieceId ||
    runtime.aimRuntime.activeAim?.pieceId === pieceId;
  runtime.selectablePieceIds.delete(pieceId);
  if (wasSelected) {
    cancelInteraction(runtime, true);
  }
  runtime.hiddenPieceIds.delete(pieceId);
  handleAimPieceRemoved(runtime.aimRuntime, pieceId);
  if (wasSelected && runtime.mode === "billiards") {
    beginCameraRestore(runtime, runtime.strategy.cameraPolicy);
  }
}

/**
 * 결과 화면이 열릴 때 진행 중 입력·펄스·카메라 보간을 정리하고 조작을 잠근다.
 */
export function lockInputForMatchOver(runtime: InputRuntime): void {
  hidePieceHover(runtime);
  cancelInteraction(runtime, true);
  runtime.cameraTransition = null;
  runtime.heldCameraKeys.clear();
  for (const pulse of runtime.aimRuntime.pulses.values()) {
    pulse.mesh.scale.copy(pulse.baseScale);
  }
  runtime.aimRuntime.pulses.clear();
  runtime.sceneRuntime.controls.enabled = false;
}

/**
 * 새 32개 말 id를 선택 목록에 넣고 현재 모드를 보존한 백 기본 시점으로 즉시 돌아간다.
 */
export function resetInputAfterMatch(
  runtime: InputRuntime,
  pieceIds: Iterable<string>,
): void {
  hidePieceHover(runtime);
  cancelInteraction(runtime, true);
  runtime.cameraTransition = null;
  runtime.selectablePieceIds = new Set(pieceIds);
  runtime.heldCameraKeys.clear();
  runtime.lastUpdateTime = null;
  runtime.adaptiveCloseDistance = null;
  runtime.failureReason = null;
  const controls = runtime.sceneRuntime.controls;
  const policy = runtime.strategy.cameraPolicy;
  const distance = runtime.sceneRuntime.minimumCameraDistance;
  const minPolarAngle = MathUtils.degToRad(
    90 - policy.maxPitchDegrees,
  );
  const maxPolarAngle = MathUtils.degToRad(
    90 - policy.minPitchDegrees,
  );
  const phi = MathUtils.clamp(
    Math.PI / 2 - MathUtils.degToRad(CAMERA_PITCH_DEG),
    minPolarAngle,
    maxPolarAngle,
  );
  controls.target.set(0, 0, 0);
  controls.minPolarAngle = minPolarAngle;
  controls.maxPolarAngle = maxPolarAngle;
  controls.minDistance = distance;
  controls.maxDistance =
    runtime.mode === "classic"
      ? Math.max(
          distance * 1.8,
          runtime.sceneRuntime.boardHalfExtent * 4,
        )
      : distance;
  runtime.sceneRuntime.camera.position
    .setFromSpherical(new Spherical(distance, phi, Math.PI))
    .add(controls.target);
  runtime.sceneRuntime.camera.lookAt(controls.target);
  runtime.lastValidAzimuth = Math.PI;
  controls.enableDamping = true;
  controls.enabled = true;
  controls.update();
}
