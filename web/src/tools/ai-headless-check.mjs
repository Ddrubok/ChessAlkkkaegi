import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  Mesh,
  MeshBasicMaterial,
  Scene,
  Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createServer } from "vite";

const webRoot = fileURLToPath(new URL("../..", import.meta.url));
const vite = await createServer({
  root: webRoot,
  logLevel: "error",
  appType: "custom",
  server: { middlewareMode: true },
});

/**
 * 두 JSON 호환 결정 결과가 값과 필드 순서까지 같은지 확인한다.
 */
function assertSame(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${label} 실패: expected=${JSON.stringify(expected)}, actual=${JSON.stringify(actual)}`,
    );
  }
}

/**
 * 실제 GLB의 여섯 말 지오메트리를 Node에서 읽어 종류별로 반환한다.
 */
async function loadPieceGeometries(pieceTypes) {
  const bytes = await readFile(
    new URL("../../public/assets/chess-pieces.glb", import.meta.url),
  );
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  );
  const gltf = await new Promise((resolve, reject) => {
    new GLTFLoader().parse(arrayBuffer, "", resolve, reject);
  });
  const geometries = new Map();
  gltf.scene.traverse((object) => {
    if (object.isMesh && pieceTypes.includes(object.name)) {
      object.geometry.computeBoundingBox();
      geometries.set(object.name, object.geometry);
    }
  });
  for (const type of pieceTypes) {
    if (!geometries.has(type)) {
      throw new Error(`헤드리스 GLB에서 ${type} 지오메트리를 찾지 못했습니다.`);
    }
  }
  return geometries;
}

/**
 * 현재 살아 있는 모든 Rapier 바디의 위치·회전·속도와 크기 범위를 검사한다.
 */
function assertBodiesHealthy(physicsRuntime, label) {
  for (const binding of physicsRuntime.pieces.values()) {
    const translation = binding.body.translation();
    const rotation = binding.body.rotation();
    const linearVelocity = binding.body.linvel();
    const angularVelocity = binding.body.angvel();
    const values = [
      translation.x,
      translation.y,
      translation.z,
      rotation.x,
      rotation.y,
      rotation.z,
      rotation.w,
      linearVelocity.x,
      linearVelocity.y,
      linearVelocity.z,
      angularVelocity.x,
      angularVelocity.y,
      angularVelocity.z,
    ];
    if (!values.every(Number.isFinite)) {
      throw new Error(`${label}: ${binding.instance.id}에서 NaN/Infinity를 감지했습니다.`);
    }
    if (
      Math.max(
        Math.abs(translation.x),
        Math.abs(translation.y),
        Math.abs(translation.z),
      ) > 100
    ) {
      throw new Error(
        `${label}: ${binding.instance.id} 위치가 폭발 범위 100을 넘었습니다.`,
      );
    }
  }
}

try {
  const [
    aiModule,
    configModule,
    layoutModule,
    physicsModule,
    turnModule,
  ] = await Promise.all([
    vite.ssrLoadModule("/src/ai.ts"),
    vite.ssrLoadModule("/src/config.ts"),
    vite.ssrLoadModule("/src/layout.ts"),
    vite.ssrLoadModule("/src/physics.ts"),
    vite.ssrLoadModule("/src/turn.ts"),
  ]);
  const {
    computeAiPower,
    createAiRuntime,
    decideAiShot,
    updateAiRuntime,
  } = aiModule;
  const deterministicBoard = [
    { id: "black-a", side: "black", x: 2, z: 2 },
    { id: "black-b", side: "black", x: -3, z: 1 },
    { id: "white-a", side: "white", x: 0, z: 0 },
    { id: "white-b", side: "white", x: 4, z: -1 },
  ];
  const firstDecision = decideAiShot(
    deterministicBoard,
    0.6,
    7,
    7,
  );
  const secondDecision = decideAiShot(
    [...deterministicBoard].reverse(),
    0.6,
    7,
    7,
  );
  assertSame(secondDecision, firstDecision, "AI 결정성");
  console.log(
    `[통과] 결정성: ${JSON.stringify(firstDecision)}`,
  );

  const fixedBoard = [
    { id: "black-a-chain", side: "black", x: -1, z: 0 },
    { id: "black-z-edge", side: "black", x: 2, z: 2 },
    { id: "white-a-central", side: "white", x: 0, z: 0 },
    { id: "white-b-central-back", side: "white", x: 1, z: 0 },
    { id: "white-y-edge-inner", side: "white", x: 3, z: 2 },
    { id: "white-z-edge-outer", side: "white", x: 4, z: 2 },
  ];
  const bandDecisions = [
    { stage: 1, judgement: "random" },
    { stage: 4, judgement: "edge" },
    { stage: 7, judgement: "edge" },
    { stage: 8, judgement: "chain" },
    { stage: 10, judgement: "optimal" },
  ].map(({ stage, judgement }) => {
    const decision = decideAiShot(
      fixedBoard,
      1,
      0,
      stage,
    );
    if (decision === null || decision.judgement !== judgement) {
      throw new Error(
        `스테이지 ${stage} 판단 구간 실패: ${JSON.stringify(decision)}`,
      );
    }
    return decision;
  });
  const expectedBandSelections = [
    ["black-z-edge", "white-a-central"],
    ["black-z-edge", "white-z-edge-outer"],
    ["black-z-edge", "white-z-edge-outer"],
    ["black-a-chain", "white-a-central"],
    ["black-z-edge", "white-y-edge-inner"],
  ];
  assertSame(
    bandDecisions.map((decision) => [
      decision.pieceId,
      decision.targetPieceId,
    ]),
    expectedBandSelections,
    "구간별 판단 선택",
  );
  console.log(
    `[통과] 구간별 판단: ${bandDecisions.map((decision) => `${decision.judgement}=${decision.pieceId}→${decision.targetPieceId}`).join(", ")}`,
  );

  const expectedAimErrors = [10, 7, 3, 0];
  const black = (x, z, id = "b") => ({ id, side: "black", x, z });
  const white = (x, z, id = "w") => ({ id, side: "white", x, z });
  const pick = (stage, ...pieces) => decideAiShot(pieces, 1, 0, stage);
  const defended = { ...white(4, 0, "king"), fixed: true };
  assertSame(pick(4, black(0, 0), defended, white(1, 1)).targetPieceId, "w", "방어 중인 킹 회피");
  assertSame(pick(4, black(0, 0), defended).targetPieceId, "king", "다른 길이 없는 판의 턴 유지");
  assertSame(pick(4, black(3.7, 0), white(3.1, 0, "inward"), white(3.7, 2)).targetPieceId,
    "w", "가까운 외곽보다 실제로 밀리는 방향");
  const guardedLine = [black(0, 0, "rear"), black(1, 0, "front"), white(4, 0)];
  assertSame(pick(4, ...guardedLine).pieceId, "front", "아군을 먼저 치는 경로 회피");
  assertSame(pick(5, black(-3, 0), white(4, 0, "far"), white(-3, 2)).targetPieceId,
    "w", "중앙 구멍을 가로지르는 지상 경로 회피");
  assertSame(pick(5, { ...black(-3, 0), knight: true }, white(4, 0, "far"), white(-3, 2)).targetPieceId,
    "far", "나이트는 공중 경로 검사에 위임");
  assertSame(pick(9, black(1.5, 2.5), white(1.5, 0.5, "peg"), white(-2, 2.5)).targetPieceId,
    "w", "c6 핀에 막힌 지상 경로 회피");
  assertSame(decideAiShot(fixedBoard, 1, 0, 7, {}, "weekly").judgement, "chain", "주간 도전 판단 유지");
  assertSame(pick(8, black(0, 0), white(1, 0, "near"), white(0, 2), white(0, 3, "behind")).targetPieceId,
    "w", "정렬된 두 말 연쇄 우선");
  const last = [black(0, 2), white(0, -2)];
  const finish = decideAiShot(last, 0.536, 0, 10);
  if (!(finish.power > 0 && finish.power < configModule.AI_BASE_POWER_MIN)) throw new Error("결승판 마지막 말의 세기 조절 실패");
  assertSame(decideAiShot(last, 0.536, 0, 10, { minimumPower: 0.5 }).power, 0.5, "명시한 최저 세기 보존");
  assertSame(decideAiShot(last, 0.536, 0, 10, {}, "weekly").power, 1, "주간 도전 세기 보존");
  const crowded = [black(0, 3), black(3, 3, "other"), white(0, -2), white(0, -3, "back")];
  assertSame([0, 1].map(counter => decideAiShot(crowded, 1, counter, 10).power),
    [0.6, 0.975], "결승 첫 응수 뒤 연쇄 세기 복원");
  console.log("[통과] 아군·킹 방어·구멍·핀·도약·연쇄·결승판·주간 도전");
  const configuredAimErrors =
    configModule.AI_STAGE_DECISION_BANDS.map(
      (band) => band.maximumAimErrorDegrees,
    );
  assertSame(
    configuredAimErrors,
    expectedAimErrors,
    "구간별 조준 오차표",
  );
  const aimErrorProbeBoard = [
    { id: "black-probe", side: "black", x: 0, z: 0 },
    { id: "white-probe", side: "white", x: 3, z: 4 },
  ];
  const stageLimits = [10, 9, 8, 7, 17 / 3, 13 / 3, 3, 2, 1, 0];
  const measuredAimErrors = stageLimits.map(
    (expectedMaximum, index) => {
      const stage = index + 1;
      let maximumDeviation = 0;
      for (let shotCounter = 0; shotCounter < 20_000; shotCounter += 1) {
        const decision = decideAiShot(
          aimErrorProbeBoard,
          1,
          shotCounter,
          stage,
        );
        if (decision === null) {
          throw new Error(
            `스테이지 ${stage} 오차 측정 결정을 만들지 못했습니다.`,
          );
        }
        maximumDeviation = Math.max(
          maximumDeviation,
          Math.abs(decision.variationDegrees),
        );
      }
      if (
        maximumDeviation > expectedMaximum + 1e-12 ||
        (expectedMaximum > 0 &&
          maximumDeviation < expectedMaximum * 0.999)
      ) {
        throw new Error(
          `스테이지 ${stage} 오차 상한 실측 실패: expected=${expectedMaximum}, measured=${maximumDeviation}`,
        );
      }
      return maximumDeviation;
    },
  );
  const stage10Decision = decideAiShot(
    aimErrorProbeBoard,
    1,
    123,
    10,
    { jitterDegrees: 10 },
  );
  if (
    stage10Decision === null ||
    stage10Decision.variationDegrees !== 0 ||
    stage10Decision.direction.x !== 0.6 ||
    stage10Decision.direction.z !== 0.8
  ) {
    throw new Error(
      `스테이지 10 순수 조준 실패: ${JSON.stringify(stage10Decision)}`,
    );
  }
  console.log(
    `[통과] 조준 오차 상한: configured=${configuredAimErrors.join("/")}, measured=${measuredAimErrors.map((value) => value.toFixed(6)).join("/")}, stage10Pure=${stage10Decision.direction.x.toFixed(1)}/${stage10Decision.direction.z.toFixed(1)}`,
  );

  const minimumPower = computeAiPower(0, 0.6);
  const maximumPower = computeAiPower(1_000_000, 0.6);
  if (minimumPower !== 0.35 || maximumPower !== 1) {
    throw new Error(
      `세기 클램프 실패: min=${minimumPower}, max=${maximumPower}`,
    );
  }
  console.log(
    `[통과] 세기 클램프: near-zero=${minimumPower}, huge=${maximumPower}`,
  );

  const meta = JSON.parse(
    await readFile(
      new URL("../../public/assets/chess-set.meta.json", import.meta.url),
      "utf8",
    ),
  );
  const boardHalfExtent = configModule.deriveBoardHalfExtent(
    meta.cellSize,
  );
  const physicsRuntime = await physicsModule.createPhysicsRuntime(
    meta,
    layoutModule.PIECE_INSTANCES,
    boardHalfExtent,
  );
  const preSettle = physicsModule.preSettlePhysics(physicsRuntime);
  const geometries = await loadPieceGeometries(
    configModule.PIECE_TYPES,
  );
  function createBoardScene(board) {
    const scene = new Scene();
    const pieceMeshes = new Map();
    const material = new MeshBasicMaterial();
    for (const binding of board.pieces.values()) {
      const mesh = new Mesh(
        geometries.get(binding.instance.type),
        material,
      );
      const translation = binding.body.translation();
      const rotation = binding.body.rotation();
      mesh.name = binding.instance.id;
      mesh.position.set(translation.x, translation.y, translation.z);
      mesh.quaternion.set(
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w,
      );
      mesh.updateMatrixWorld(true);
      scene.add(mesh);
      pieceMeshes.set(binding.instance.id, mesh);
    }
    return {
      scene,
      pieceMeshes,
      controls: { enabled: true },
    };
  }
  const sceneRuntime = createBoardScene(physicsRuntime);
  const tuningSettings = {
    maxLaunchSpeed: configModule.MAX_LAUNCH_SPEED,
    strikeHeightRatio: configModule.STRIKE_HEIGHT_RATIO,
  };
  const turnRuntime = turnModule.createTurnRuntime(
    physicsRuntime,
    sceneRuntime,
    tuningSettings,
  );
  turnModule.setTurnGameMode(turnRuntime, "stage");
  const aiRuntime = createAiRuntime(
    physicsRuntime,
    sceneRuntime,
    turnRuntime,
    meta.cellSize,
    () => "stage",
  );
  let realTime = 0;
  const shotSummaries = [];
  for (let shot = 0; shot < 3; shot += 1) {
    turnRuntime.currentSide = "black";
    turnRuntime.phase = "ready";
    updateAiRuntime(aiRuntime, realTime);
    realTime += 800;
    updateAiRuntime(aiRuntime, realTime);
    if (turnRuntime.pendingLaunch === null) {
      throw new Error(`${shot + 1}번째 AI 발사가 큐에 들어가지 않았습니다.`);
    }
    let steps = 0;
    const maximumSteps = Math.ceil(
      (configModule.MAX_SETTLE_SECONDS + 15) /
        configModule.FIXED_STEP,
    );
    while (
      steps < maximumSteps &&
      turnRuntime.phase !== "ready" &&
      turnRuntime.phase !== "match-over"
    ) {
      turnModule.applyPendingLaunchBeforeStep(turnRuntime);
      physicsRuntime.world.step();
      turnModule.updateTurnAfterStep(
        turnRuntime,
        configModule.FIXED_STEP,
      );
      assertBodiesHealthy(physicsRuntime, `${shot + 1}번째 발사`);
      steps += 1;
    }
    if (turnRuntime.phase === "match-over") {
      throw new Error(`${shot + 1}번째 스모크 발사에서 대국이 조기 종료됐습니다.`);
    }
    if (turnRuntime.phase !== "ready") {
      throw new Error(
        `${shot + 1}번째 발사가 ${steps} step 안에 정착하지 못했습니다.`,
      );
    }
    let sleepSteps = 0;
    while (
      sleepSteps < configModule.PRE_SETTLE_MAX_STEPS &&
      ![...physicsRuntime.pieces.values()].every((binding) =>
        binding.body.isSleeping(),
      )
    ) {
      physicsRuntime.world.step();
      turnModule.updateTurnAfterStep(
        turnRuntime,
        configModule.FIXED_STEP,
      );
      assertBodiesHealthy(
        physicsRuntime,
        `${shot + 1}번째 후속 수면`,
      );
      sleepSteps += 1;
    }
    const sleepingCount = [...physicsRuntime.pieces.values()].filter(
      (binding) => binding.body.isSleeping(),
    ).length;
    if (sleepingCount !== physicsRuntime.pieces.size) {
      throw new Error(
        `${shot + 1}번째 발사 후 수면 실패: ${sleepingCount}/${physicsRuntime.pieces.size}`,
      );
    }
    shotSummaries.push({
      shot: shot + 1,
      settleSteps: steps,
      sleepSteps,
      pieces: physicsRuntime.pieces.size,
    });
    realTime += 1_000;
  }
  const counts = turnModule.countRemainingPieces(turnRuntime);
  assertBodiesHealthy(physicsRuntime, "3발 종료");
  const { computeStrikeApplicationPoint } = await vite.ssrLoadModule("/src/aimparams.ts");
  const instance = id => layoutModule.PIECE_INSTANCES.find(piece => piece.id === id);
  // 실제 충돌과 턴 종료까지 확인한다. 후반의 세 말만 남은 국면을 재구성한다.
  async function endgame(stageNumber, roster, shoot) {
    const board = await physicsModule.createPhysicsRuntime(meta, roster, boardHalfExtent, { gameMode: "stage", stageNumber });
    physicsModule.preSettlePhysics(board);
    const scene = createBoardScene(board);
    const turns = turnModule.createTurnRuntime(board, scene, tuningSettings);
    turnModule.setTurnGameMode(turns, "stage");
    shoot(board, scene, turns);
    if (!turns.pendingLaunch) throw new Error("종반 샷 예약 실패");
    let steps = 0;
    while (turns.phase !== "ready" && turns.phase !== "match-over") {
      if (++steps > 12 / configModule.FIXED_STEP) throw new Error(`${stageNumber}단계 종반 샷 12초 초과`);
      turnModule.applyPendingLaunchBeforeStep(turns);
      board.world.step();
      turnModule.updateTurnAfterStep(turns, configModule.FIXED_STEP);
    }
    const remaining = turnModule.countRemainingPieces(turns);
    board.world.free();
    console.log(`[통과] ${stageNumber}단계 종반 ${steps} step, 백 ${remaining.white} 흑 ${remaining.black}`);
    return remaining;
  }
  const rolling = ["black-bishop-c8", "white-pawn-c2", "white-bishop-c1"].map(instance);
  const settled = await endgame(5, rolling, (board, scene, turns) => {
    turns.currentSide = "black";
    const ai = createAiRuntime(board, scene, turns, meta.cellSize, () => "stage", () => 5, null,
      () => ({ minimumPower: 0.22, maximumPower: 0.22 }));
    ai.shotCounter = 1;
    updateAiRuntime(ai, 0);
    updateAiRuntime(ai, 800);
  });
  assertSame(settled, { white: 2, black: 1 }, "장시간 구르던 말의 잔여 회전 정리");
  const comeback = ["white-bishop-c1", "black-pawn-a7", "black-pawn-b7"].map((id, index) =>
    ({ ...instance(id), startingSquare: { file: "d", rank: [1, 7, 8][index] } }));
  const result = await endgame(10, comeback, (board, scene, turns) => {
    const pieceId = comeback[0].id;
    const applicationPoint = computeStrikeApplicationPoint(board.pieces.get(pieceId),
      scene.pieceMeshes.get(pieceId), tuningSettings.strikeHeightRatio);
    turnModule.queueTurnLaunch(turns, { pieceId, direction: new Vector3(0, 0, 1),
      normalizedPower: 1, applicationPoint, speedMultiplier: 1 });
  });
  assertSame(result, { white: 1, black: 0 }, "비숍 한 말로 폰 둘을 밀어내는 역전 경로");
  console.log(
    `[통과] 실제 32말 AI 3발 스모크: preSettle=${preSettle.steps} step, shots=${JSON.stringify(shotSummaries)}, remaining=${JSON.stringify(counts)}, sleeping=${physicsRuntime.pieces.size}/${physicsRuntime.pieces.size}`,
  );
} finally {
  await vite.close();
}
