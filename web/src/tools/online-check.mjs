import "./headless-browser-env.mjs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { BoxGeometry, Mesh, MeshStandardMaterial, Scene, Vector3 } from "three";
import { createServer } from "vite";

const webRoot = fileURLToPath(new URL("../..", import.meta.url));
const vite = await createServer({
  root: webRoot,
  configFile: false,
  logLevel: "error",
  appType: "custom",
  server: { middlewareMode: true },
});

/**
 * 조건이 거짓이면 검증 이름과 실제 값을 포함해 즉시 중단한다.
 */
function assertCondition(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

/**
 * 실제 JSON 직렬화와 같은 UTF-8 메시지 바이트 수를 센다.
 */
function measureMessageBytes(message) {
  return new TextEncoder().encode(JSON.stringify(message)).byteLength;
}

/**
 * 스냅샷 복구 전후의 살아 있는 말·수면·속도·pose를 원시 수치로 계측한다.
 */
function captureRecoveryBodies(runtime) {
  return {
    step: runtime.turnRuntime.physicsStepNumber,
    pieces: [...runtime.physicsRuntime.pieces.values()]
      .sort((left, right) =>
        left.instance.id.localeCompare(right.instance.id),
      )
      .map((binding) => {
        const position = binding.body.translation();
        const rotation = binding.body.rotation();
        const linearVelocity = binding.body.linvel();
        const angularVelocity = binding.body.angvel();
        return {
          id: binding.instance.id,
          p: [position.x, position.y, position.z],
          q: [
            rotation.x,
            rotation.y,
            rotation.z,
            rotation.w,
          ],
          linearSpeed: Math.hypot(
            linearVelocity.x,
            linearVelocity.y,
            linearVelocity.z,
          ),
          angularSpeed: Math.hypot(
            angularVelocity.x,
            angularVelocity.y,
            angularVelocity.z,
          ),
          sleeping: binding.body.isSleeping(),
        };
      }),
  };
}

/**
 * 권위 스냅샷과 실제 바디 pose 사이의 원시 수치 차이를 센다.
 */
function compareSnapshotBodies(snapshot, captured) {
  const actualById = new Map(
    captured.pieces.map((piece) => [piece.id, piece]),
  );
  let movedPieces = 0;
  let maxPositionDelta = 0;
  let maxRotationDelta = 0;
  const changed = [];
  for (const expected of snapshot.pieces) {
    const actual = actualById.get(expected.id);
    if (actual === undefined) {
      continue;
    }
    const positionDelta = Math.max(
      ...expected.p.map((value, index) =>
        Math.abs(value - actual.p[index]),
      ),
    );
    const rotationDelta = Math.max(
      ...expected.q.map((value, index) =>
        Math.abs(value - actual.q[index]),
      ),
    );
    if (positionDelta > 0 || rotationDelta > 0) {
      movedPieces += 1;
      changed.push({
        id: expected.id,
        positionDelta,
        rotationDelta,
      });
    }
    maxPositionDelta = Math.max(maxPositionDelta, positionDelta);
    maxRotationDelta = Math.max(maxRotationDelta, rotationDelta);
  }
  return {
    movedPieces,
    maxPositionDelta,
    maxRotationDelta,
    changed,
  };
}

/**
 * 두 온라인 런타임 사이에서 동기적으로 메시지를 전달하고 전체 로그를 보존한다.
 */
function createFakeTransportPair() {
  const createEndpoint = (sender) => {
    const messageHandlers = new Set();
    const stateHandlers = new Set();
    const deferredMessages = [];
    return {
      sender,
      peer: null,
      log: [],
      dropKinds: new Set(),
      deferMessages: false,
      disconnectCause: null,
      beforeDeliver: null,
      afterDeliver: null,
      // 실제 데이터 채널처럼 닫힌 뒤 전송을 즉시 거절하기 위한 연결 상태다.
      connected: true,
      send(payload) {
        if (!this.connected) {
          throw new Error(
            "P2P 데이터 채널이 아직 연결되지 않았습니다.",
          );
        }
        const cloned = JSON.parse(JSON.stringify(payload));
        this.log.push({ sender, payload: cloned });
        if (this.dropKinds.has(cloned.kind)) {
          return;
        }
        if (this.deferMessages) {
          deferredMessages.push(cloned);
          return;
        }
        this.deliver(cloned);
      },
      deliver(payload) {
        this.beforeDeliver?.(payload);
        for (const handler of this.peer.messageHandlers) {
          handler(payload);
        }
        this.afterDeliver?.(payload);
      },
      flushDeferred() {
        for (const payload of deferredMessages.splice(0)) {
          this.deliver(payload);
        }
      },
      onMessage(handler) {
        messageHandlers.add(handler);
        return () => messageHandlers.delete(handler);
      },
      onStateChange(handler) {
        stateHandlers.add(handler);
        handler("connected");
        return () => stateHandlers.delete(handler);
      },
      close() {
        if (!this.connected) {
          return;
        }
        this.connected = false;
        this.disconnectCause = "graceful-close";
        for (const handler of stateHandlers) {
          handler("disconnected");
        }
        if (this.peer !== null) {
          this.peer.connected = false;
          this.peer.disconnectCause = "peer-connection-failed";
          for (const handler of this.peer.stateHandlers) {
            handler("disconnected");
          }
        }
      },
      messageHandlers,
      stateHandlers,
    };
  };
  const host = createEndpoint("host");
  const guest = createEndpoint("guest");
  host.peer = guest;
  guest.peer = host;
  return { host, guest };
}

/**
 * turn.ts가 요구하는 최소 씬 연결을 만들고 카메라 애니메이션은 생략한다.
 */
function createHeadlessSceneRuntime(physicsRuntime) {
  const scene = new Scene();
  const pieceMeshes = new Map();
  const geometry = new BoxGeometry(1, 1, 1);
  const geometries = new Map([...physicsRuntime.massProperties.keys()].map(type => [type, geometry]));
  const whitePieceMaterial = new MeshStandardMaterial();
  const blackPieceMaterial = new MeshStandardMaterial();
  for (const binding of physicsRuntime.pieces.values()) {
    const mesh = new Mesh(geometry, binding.instance.side === "white" ? whitePieceMaterial : blackPieceMaterial);
    mesh.name = binding.instance.id;
    scene.add(mesh);
    pieceMeshes.set(binding.instance.id, mesh);
  }
  return {
    scene,
    pieceMeshes,
    recoveryAssets: { meta: physicsRuntime.recoveryMeta, geometries },
    recoverySpawnOptions: physicsRuntime.recoverySpawnOptions,
    whitePieceMaterial,
    blackPieceMaterial,
    controls: { enabled: true },
  };
}

/**
 * 버프 없는 실제 32말 온라인 표준 월드 하나를 만든다.
 */
async function createMatchRuntime(modules, meta) {
  const physicsRuntime =
    await modules.physics.createPhysicsRuntime(
      meta,
      modules.layout.PIECE_INSTANCES,
      modules.config.deriveBoardHalfExtent(meta.cellSize),
      { gameMode: "online", stageNumber: 1 },
    );
  modules.physics.preSettlePhysics(physicsRuntime);
  const sceneRuntime =
    createHeadlessSceneRuntime(physicsRuntime);
  const turnRuntime = modules.turn.createTurnRuntime(
    physicsRuntime,
    sceneRuntime,
    modules.tuning.createDefaultRuntimeTuningSettings(),
  );
  modules.turn.setTurnGameMode(turnRuntime, "online");
  return { physicsRuntime, sceneRuntime, turnRuntime };
}

/**
 * 재대결도 최초 대국과 같은 물리 스폰·사전 정착 경로로 32말 표준 월드를 다시 만든다.
 */
function resetMatchRuntime(modules, meta, runtime) {
  modules.physics.resetPhysicsPieces(
    runtime.physicsRuntime,
    meta,
    modules.layout.PIECE_INSTANCES,
    { gameMode: "online", stageNumber: 1 },
  );
  modules.physics.preSettlePhysics(runtime.physicsRuntime);
  for (const mesh of runtime.sceneRuntime.pieceMeshes.values()) {
    runtime.sceneRuntime.scene.remove(mesh);
  }
  runtime.sceneRuntime.pieceMeshes.clear();
  for (const binding of runtime.physicsRuntime.pieces.values()) {
    const mesh = new Mesh();
    mesh.name = binding.instance.id;
    runtime.sceneRuntime.scene.add(mesh);
    runtime.sceneRuntime.pieceMeshes.set(binding.instance.id, mesh);
  }
  modules.turn.resetTurnRuntime(runtime.turnRuntime);
  modules.turn.setTurnGameMode(runtime.turnRuntime, "online");
}

/**
 * 현재 로컬 진영의 id 정렬 말 하나를 중앙 방향으로 약하게 발사할 요청을 만든다.
 */
function createScriptedRequest(runtime, turnIndex) {
  const candidates = [...runtime.physicsRuntime.pieces.values()]
    .filter(
      (binding) =>
        binding.instance.side === runtime.turnRuntime.currentSide,
    )
    .sort((left, right) =>
      left.instance.id < right.instance.id
        ? -1
        : left.instance.id > right.instance.id
          ? 1
          : 0,
    );
  const binding = candidates[turnIndex % candidates.length];
  if (binding === undefined) {
    throw new Error(`${turnIndex}번 온라인 턴 발사 말이 없습니다.`);
  }
  const translation = binding.body.translation();
  const direction = new Vector3(
    -translation.x,
    0,
    -translation.z,
  );
  if (direction.lengthSq() < 1e-12) {
    direction.set(
      0,
      0,
      binding.instance.side === "white" ? 1 : -1,
    );
  } else {
    direction.normalize();
  }
  return {
    pieceId: binding.instance.id,
    direction,
    normalizedPower: 0.08,
    applicationPoint: binding.body.worldCom(),
    speedMultiplier: 1,
  };
}

/**
 * 상대 headless 연출을 즉시 큐에 넣고 두 실제 월드를 같은 fixed step으로 정착시킨다.
 */
function settlePair(modules, host, guest, hostOnline, guestOnline) {
  hostOnline.update(performance.now());
  guestOnline.update(performance.now());
  const maximumSteps = Math.ceil(
    (modules.config.MAX_SETTLE_SECONDS * 2) /
      modules.config.FIXED_STEP,
  );
  let steps = 0;
  while (
    steps < maximumSteps &&
    (host.turnRuntime.phase !== "ready" ||
      guest.turnRuntime.phase !== "ready")
  ) {
    for (const runtime of [host, guest]) {
      modules.turn.applyPendingLaunchBeforeStep(
        runtime.turnRuntime,
      );
      runtime.physicsRuntime.world.step();
      modules.turn.updateTurnAfterStep(
        runtime.turnRuntime,
        modules.config.FIXED_STEP,
      );
    }
    steps += 1;
  }
  assertCondition(
    host.turnRuntime.phase === "ready" &&
      guest.turnRuntime.phase === "ready",
    `온라인 두 월드가 ${maximumSteps} step 안에 정착하지 못했습니다: host=${host.turnRuntime.phase}, guest=${guest.turnRuntime.phase}`,
  );
  return steps;
}

/**
 * 상대에게 입력이 도착하지 않은 실제 단절 직전처럼 한 월드만 기존 fixed-step 정착 경로로 진행한다.
 */
function settleSingle(modules, runtime) {
  const maximumSteps = Math.ceil(
    (modules.config.MAX_SETTLE_SECONDS * 2) /
      modules.config.FIXED_STEP,
  );
  let steps = 0;
  while (
    steps < maximumSteps &&
    runtime.turnRuntime.phase !== "ready"
  ) {
    modules.turn.applyPendingLaunchBeforeStep(
      runtime.turnRuntime,
    );
    runtime.physicsRuntime.world.step();
    modules.turn.updateTurnAfterStep(
      runtime.turnRuntime,
      modules.config.FIXED_STEP,
    );
    steps += 1;
  }
  assertCondition(
    runtime.turnRuntime.phase === "ready",
    `방장 단독 월드가 ${maximumSteps} step 안에 정착하지 못했습니다: ${runtime.turnRuntime.phase}`,
  );
  return steps;
}

/**
 * 재대결 상태 머신 한 사례가 사용할 두 표준 월드와 실제 온라인 런타임을 만든다.
 */
async function createRematchCheckPair(modules, meta, label) {
  const host = await createMatchRuntime(modules, meta);
  const guest = await createMatchRuntime(modules, meta);
  const transports = createFakeTransportPair();
  const counters = {
    hostPrepared: 0,
    guestPrepared: 0,
    hostStarted: 0,
    guestStarted: 0,
    guestFailure: null,
    hostGate: null,
  };
  const hostOnline = modules.online.createOnlineRuntime(
    transports.host,
    host.turnRuntime,
    null,
    "white",
    {
      prepareRematch: async () => {
        counters.hostPrepared += 1;
        if (counters.hostGate) await counters.hostGate;
        resetMatchRuntime(modules, meta, host);
      },
      onRematchStarted: () => {
        counters.hostStarted += 1;
      },
    },
    { matchId: `rematch-check-${label}`, getLocalDisplayName: () => 'HostName' },
  );
  const guestOnline = modules.online.createOnlineRuntime(
    transports.guest,
    guest.turnRuntime,
    null,
    "black",
    {
      prepareRematch: async () => {
        counters.guestPrepared += 1;
        if (counters.guestFailure === "reject") throw new Error("injected prepare failure");
        resetMatchRuntime(modules, meta, guest);
        if (counters.guestFailure === "hash") {
          const piece = guest.physicsRuntime.pieces.values().next().value;
          const position = piece.body.translation();
          piece.body.setTranslation({ ...position, x: position.x + 1 }, true);
        }
      },
      onRematchStarted: () => {
        counters.guestStarted += 1;
      },
    },
    { matchId: `rematch-check-${label}`, getLocalDisplayName: () => 'GuestName' },
  );
  hostOnline.startMatch();
  guestOnline.startMatch();
  await Promise.all([
    hostOnline.waitUntilReady(),
    guestOnline.waitUntilReady(),
  ]);
  assertCondition(hostOnline.opponentDisplayName === 'GuestName' && guestOnline.opponentDisplayName === 'HostName', `${label} initial friendly names were not exchanged`);
  hostOnline.resign("white");
  assertCondition(
    host.turnRuntime.phase === "match-over" &&
      guest.turnRuntime.phase === "match-over",
    `${label} 재대결 검증용 이전 결과가 양쪽에 남지 않았습니다.`,
  );
  return {
    host,
    guest,
    transports,
    counters,
    hostOnline,
    guestOnline,
  };
}

/**
 * 재대결 비동기 보드 준비와 ready 해시 교환이 모두 끝날 때까지 기다린다.
 */
async function flushRematchPair(pair) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await Promise.all([
      pair.hostOnline.flush(),
      pair.guestOnline.flush(),
    ]);
    if (pair.hostOnline.active && pair.guestOnline.active) {
      return;
    }
  }
}

/**
 * 두 재대결 월드를 정리해 다음 사례에 Rapier 자원이 남지 않게 한다.
 */
function closeRematchPair(pair) {
  pair.hostOnline.close();
  pair.guestOnline.close();
  pair.host.physicsRuntime.world.free();
  pair.guest.physicsRuntime.world.free();
}

try {
  const [
    config,
    layout,
    online,
    physics,
    stateHash,
    tuning,
    turn,
  ] = await Promise.all([
    vite.ssrLoadModule("/src/config.ts"),
    vite.ssrLoadModule("/src/layout.ts"),
    vite.ssrLoadModule("/src/online.ts"),
    vite.ssrLoadModule("/src/physics.ts"),
    vite.ssrLoadModule("/src/state-hash.ts"),
    vite.ssrLoadModule("/src/tuning.ts"),
    vite.ssrLoadModule("/src/turn.ts"),
  ]);
  const modules = {
    config,
    layout,
    online,
    physics,
    stateHash,
    tuning,
    turn,
  };
  const meta = JSON.parse(
    await readFile(
      new URL(
        "../../public/assets/chess-set.meta.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  {
    const authority = await createMatchRuntime(modules, meta);
    const follower = await createMatchRuntime(modules, meta);
    const boostedDeck = { Rook: { weight: 3 } };
    modules.physics.applyStrategyDecksToPhysics(authority.physicsRuntime, boostedDeck, null);
    modules.physics.applyStrategyDecksToPhysics(follower.physicsRuntime, boostedDeck, null);
    const removePiece = (runtime, id) => {
      const binding = runtime.physicsRuntime.pieces.get(id);
      runtime.physicsRuntime.world.removeRigidBody(binding.body);
      runtime.physicsRuntime.pieces.delete(id);
      const mesh = runtime.sceneRuntime.pieceMeshes.get(id);
      runtime.sceneRuntime.scene.remove(mesh);
      runtime.sceneRuntime.pieceMeshes.delete(id);
    };
    removePiece(authority, "black-pawn-a7");
    removePiece(follower, "white-rook-a1");
    const snapshot = online.createOnlineStateSnapshot(authority.turnRuntime, 1);
    const beforeInvalid = await stateHash.capturePhysicsStateHash(follower.physicsRuntime);
    const serialBeforeInvalid = follower.turnRuntime.feedbackResetSerial;
    assertCondition(
      (() => { try { online.applyOnlineStateSnapshot(follower.turnRuntime, {
        ...snapshot, pieces: [...snapshot.pieces, { id: "unknown-piece", p: [0, 0, 0], q: [0, 0, 0, 1] }],
      }); return false; } catch { return true; } })(),
      "Unknown snapshot ID was accepted",
    );
    const afterInvalid = await stateHash.capturePhysicsStateHash(follower.physicsRuntime);
    assertCondition(beforeInvalid.sha256 === afterInvalid.sha256 &&
      follower.turnRuntime.feedbackResetSerial === serialBeforeInvalid,
      "Invalid snapshot mutated the local board");
    follower.turnRuntime.phase = "match-over";
    follower.sceneRuntime.controls.enabled = false;
    online.applyOnlineStateSnapshot(authority.turnRuntime, snapshot);
    const canonical = online.createOnlineStateSnapshot(authority.turnRuntime, 1);
    online.applyOnlineStateSnapshot(follower.turnRuntime, canonical);
    const restored = follower.physicsRuntime.pieces.get("white-rook-a1");
    const restoredMesh = follower.sceneRuntime.pieceMeshes.get("white-rook-a1");
    const authorityHash = await stateHash.capturePhysicsStateHash(authority.physicsRuntime);
    const followerHash = await stateHash.capturePhysicsStateHash(follower.physicsRuntime);
    assertCondition(restored && restoredMesh && restoredMesh.parent === follower.sceneRuntime.scene &&
      restored.collider && restored.body.mass() === authority.physicsRuntime.pieces.get("white-rook-a1").body.mass() &&
      !follower.physicsRuntime.pieces.has("black-pawn-a7") &&
      !follower.sceneRuntime.pieceMeshes.has("black-pawn-a7") &&
      follower.physicsRuntime.pieces.size === follower.sceneRuntime.pieceMeshes.size &&
      follower.turnRuntime.phase === "ready" && follower.sceneRuntime.controls.enabled &&
      authorityHash.sha256 === followerHash.sha256,
      "Missing-piece recovery failed to reconstruct a synchronized playable board");
    const recoveryTransport = createFakeTransportPair();
    const authorityOnline = online.createOnlineRuntime(recoveryTransport.host, authority.turnRuntime, null, "white");
    const followerOnline = online.createOnlineRuntime(recoveryTransport.guest, follower.turnRuntime, null, "black");
    authorityOnline.startMatch();
    followerOnline.startMatch();
    await Promise.all([authorityOnline.flush(), followerOnline.flush()]);
    assertCondition(authorityOnline.active && followerOnline.active, "Recovered board did not start online turns");
    for (let turnIndex = 0; turnIndex < 2; turnIndex += 1) {
      const localRuntime = turnIndex === 0 ? authority : follower;
      const localOnline = turnIndex === 0 ? authorityOnline : followerOnline;
      const queued = localOnline.queueLocalLaunch(createScriptedRequest(localRuntime, turnIndex));
      assertCondition(queued.accepted, `Recovered board rejected turn ${turnIndex}: ${queued.reason}`);
      settlePair(modules, authority, follower, authorityOnline, followerOnline);
      await Promise.all([authorityOnline.flush(), followerOnline.flush()]);
    }
    const afterTurnsAuthority = await stateHash.capturePhysicsStateHash(authority.physicsRuntime);
    const afterTurnsFollower = await stateHash.capturePhysicsStateHash(follower.physicsRuntime);
    assertCondition(afterTurnsAuthority.sha256 === afterTurnsFollower.sha256 &&
      authorityOnline.nextTurnIndex === 2 && followerOnline.nextTurnIndex === 2,
      "Recovered board failed to stay synchronized across both players' next turns");
    authorityOnline.close();
    followerOnline.close();
    for (const binding of [...authority.physicsRuntime.pieces.values()]) {
      if (binding.instance.side === "black") removePiece(authority, binding.instance.id);
    }
    const finalSnapshot = online.createOnlineStateSnapshot(authority.turnRuntime, 2);
    online.applyOnlineStateSnapshot(follower.turnRuntime, finalSnapshot);
    assertCondition(follower.turnRuntime.phase === "match-over" &&
      !follower.sceneRuntime.controls.enabled &&
      [...follower.physicsRuntime.pieces.values()].every(binding => binding.instance.side === "white"),
      "Final-board correction did not end the match");
    authority.physicsRuntime.world.free();
    follower.physicsRuntime.world.free();
    console.log("[pass] missing/extra pieces, mesh, hash, invalid ID atomicity, false/final match-over");
  }
  {
    // A real fixed-step turn removes the final opposing body. No result callback
    // or terminal phase is injected by the fixture.
    const host = await createMatchRuntime(modules, meta);
    const guest = await createMatchRuntime(modules, meta);
    const wire = createFakeTransportPair();
    const results = { host: [], guest: [], removed: { host: [], guest: [] } };
    for (const [label, runtime] of [["host", host], ["guest", guest]]) {
      for (const binding of [...runtime.physicsRuntime.pieces.values()]) {
        if (binding.instance.id === "white-rook-a1" || binding.instance.id === "black-pawn-a7") continue;
        runtime.physicsRuntime.world.removeRigidBody(binding.body);
        runtime.physicsRuntime.pieces.delete(binding.instance.id);
        const mesh = runtime.sceneRuntime.pieceMeshes.get(binding.instance.id);
        runtime.sceneRuntime.scene.remove(mesh);
        runtime.sceneRuntime.pieceMeshes.delete(binding.instance.id);
      }
      // Both pieces start on the board one square apart, with the pawn on the edge file.
      const rook = runtime.physicsRuntime.pieces.get("white-rook-a1").body;
      const lastBlack = runtime.physicsRuntime.pieces.get("black-pawn-a7").body;
      rook.setTranslation({ x: 2.5 * meta.cellSize, y: rook.translation().y, z: 0 }, true);
      lastBlack.setTranslation({ x: 3.5 * meta.cellSize, y: lastBlack.translation().y, z: 0 }, true);
      runtime.turnRuntime.onPieceRemoved = id => results.removed[label].push(id);
      runtime.turnRuntime.onMatchOver = winner => results[label].push(winner);
    }
    const hostOnline = online.createOnlineRuntime(wire.host, host.turnRuntime, null, "white", {}, { matchId: "natural-classic-final-piece" });
    const guestOnline = online.createOnlineRuntime(wire.guest, guest.turnRuntime, null, "black", {}, { matchId: "natural-classic-final-piece" });
    try {
      hostOnline.startMatch();
      guestOnline.startMatch();
      await Promise.all([hostOnline.flush(), guestOnline.flush()]);
      assertCondition(hostOnline.active && guestOnline.active, "Natural classic fixture did not become ready");
      const shot = createScriptedRequest(host, 0);
      shot.direction.set(1, 0, 0);
      shot.normalizedPower = 0.29;
      const queued = hostOnline.queueLocalLaunch(shot);
      assertCondition(queued.accepted, `Natural classic launch rejected: ${queued.reason}`);
      guestOnline.update(performance.now() + 10000);
      const maximumSteps = Math.ceil(modules.config.MAX_SETTLE_SECONDS * 2 / modules.config.FIXED_STEP);
      let steps = 0;
      while (steps < maximumSteps &&
          (host.turnRuntime.phase !== "match-over" || guest.turnRuntime.phase !== "match-over")) {
        for (const runtime of [host, guest]) {
          modules.turn.applyPendingLaunchBeforeStep(runtime.turnRuntime);
          runtime.physicsRuntime.world.step();
          modules.turn.updateTurnAfterStep(runtime.turnRuntime, modules.config.FIXED_STEP);
        }
        steps += 1;
      }
      assertCondition(steps < maximumSteps, `Natural classic turn did not end: ${JSON.stringify([...host.physicsRuntime.pieces].map(([id, p]) => [id, p.body.translation()]))}`);
      await Promise.all([hostOnline.flush(), guestOnline.flush()]);
      await Promise.all([hostOnline.flush(), guestOnline.flush()]);
      const turnHash = wire.host.log.find(entry => entry.payload.kind === "turnHash")?.payload;
      assertCondition(turnHash !== undefined, "Natural classic terminal turn did not send its authoritative hash");
      wire.host.deliver(turnHash);
      wire.host.deliver(turnHash);
      await guestOnline.flush();
      assertCondition(JSON.stringify(results.host) === '["white"]' && JSON.stringify(results.guest) === '["white"]' &&
        JSON.stringify(results.removed.host) === '["black-pawn-a7"]' &&
        JSON.stringify(results.removed.guest) === '["black-pawn-a7"]' &&
        host.turnRuntime.phase === "match-over" && guest.turnRuntime.phase === "match-over" &&
        !host.sceneRuntime.controls.enabled && !guest.sceneRuntime.controls.enabled &&
        hostOnline.nextTurnIndex === 1 && guestOnline.nextTurnIndex === 1 &&
        guestOnline.lastHashComparison?.matched === true,
        `Natural classic result mismatch: ${JSON.stringify({ results, hostPhase: host.turnRuntime.phase, guestPhase: guest.turnRuntime.phase, hostTurn: hostOnline.nextTurnIndex, guestTurn: guestOnline.nextTurnIndex, comparison: guestOnline.lastHashComparison })}`);
      console.log("[pass] natural classic final-piece fall: host victory, guest defeat, terminal hash, no duplicate result");
    } finally {
      hostOnline.close(); guestOnline.close();
      host.physicsRuntime.world.free(); guest.physicsRuntime.world.free();
    }
  }
  {
    // Settle through the real online callbacks and fake transport while injecting
    // divergent terminal boards at the physics boundary.
    const makePair = async (label) => {
      const host = await createMatchRuntime(modules, meta);
      const guest = await createMatchRuntime(modules, meta);
      const wire = createFakeTransportPair();
      const results = { host: [], guest: [], restored: 0, errors: [] };
      host.turnRuntime.onMatchOver = winner => results.host.push(winner);
      guest.turnRuntime.onMatchOver = winner => results.guest.push(winner);
      const hostOnline = online.createOnlineRuntime(wire.host, host.turnRuntime, null, "white", {}, { matchId: label });
      const guestOnline = online.createOnlineRuntime(wire.guest, guest.turnRuntime, null, "black", {
        onStateRestored: () => { results.restored += 1; },
        onProtocolError: error => results.errors.push(error),
      }, { matchId: label });
      hostOnline.startMatch();
      guestOnline.startMatch();
      await Promise.all([hostOnline.flush(), guestOnline.flush()]);
      assertCondition(hostOnline.active && guestOnline.active, `${label}: ready exchange failed`);
      return { host, guest, wire, results, hostOnline, guestOnline };
    };
    const removeSide = (runtime, side, keepOne = false) => {
      const bindings = [...runtime.physicsRuntime.pieces.values()].filter(binding => binding.instance.side === side);
      for (const binding of keepOne ? bindings.slice(1) : bindings) {
        runtime.physicsRuntime.world.removeRigidBody(binding.body);
        runtime.physicsRuntime.pieces.delete(binding.instance.id);
        const mesh = runtime.sceneRuntime.pieceMeshes.get(binding.instance.id);
        runtime.sceneRuntime.scene.remove(mesh);
        runtime.sceneRuntime.pieceMeshes.delete(binding.instance.id);
      }
    };
    const finishInjectedTurn = (pair, hostWinner, guestWinner, mutate = () => {}) => {
      const { host, guest, hostOnline, guestOnline } = pair;
      const queued = hostOnline.queueLocalLaunch(createScriptedRequest(host, 0));
      assertCondition(queued.accepted, "Injected turn launch was rejected");
      guestOnline.update(performance.now() + 10000);
      assertCondition(hostOnline.activeTurn?.turnIndex === 0 && guestOnline.activeTurn?.turnIndex === 0,
        "Injected turn did not reach both online runtimes");
      mutate();
      for (const [runtime, winner] of [[host, hostWinner], [guest, guestWinner]]) {
        runtime.turnRuntime.pendingLaunch = null;
        runtime.turnRuntime.currentSide = "black";
        runtime.turnRuntime.phase = winner === null ? "ready" : "match-over";
        runtime.turnRuntime.sceneRuntime.controls.enabled = winner === null;
        runtime.turnRuntime.onTurnSettled?.();
        if (winner !== null) runtime.turnRuntime.onMatchOver?.(winner);
      }
    };
    const dispose = pair => {
      pair.hostOnline.close(); pair.guestOnline.close();
      pair.host.physicsRuntime.world.free(); pair.guest.physicsRuntime.world.free();
    };

    const falseTerminal = await makePair("recovery-false-terminal");
    finishInjectedTurn(falseTerminal, null, "black", () => removeSide(falseTerminal.guest, "white"));
    await falseTerminal.guestOnline.flush();
    await falseTerminal.hostOnline.flush();
    await falseTerminal.guestOnline.flush();
    assertCondition(falseTerminal.results.host.length === 0 && falseTerminal.results.guest.length === 0 &&
      falseTerminal.guest.turnRuntime.phase === "ready" && falseTerminal.results.restored === 1 &&
      falseTerminal.results.errors.length === 0,
      `False guest terminal published a result or failed to restore a live board: ${JSON.stringify({ results: falseTerminal.results, phase: falseTerminal.guest.turnRuntime.phase, comparison: falseTerminal.guestOnline.lastHashComparison, guestDesync: falseTerminal.guestOnline.desyncCount, hostLog: falseTerminal.wire.host.log.map(x => x.payload.kind), guestLog: falseTerminal.wire.guest.log.map(x => x.payload.kind) })}`);
    dispose(falseTerminal);

    const opposite = await makePair("recovery-opposite-terminal");
    finishInjectedTurn(opposite, "white", "black", () => {
      removeSide(opposite.host, "black");
      removeSide(opposite.guest, "white");
    });
    await opposite.guestOnline.flush();
    await opposite.hostOnline.flush();
    await opposite.guestOnline.flush();
    assertCondition(JSON.stringify(opposite.results.host) === '["white"]' &&
      JSON.stringify(opposite.results.guest) === '["white"]' &&
      opposite.guest.turnRuntime.phase === "match-over" && opposite.results.restored === 1 &&
      opposite.results.errors.length === 0,
      "Opposite terminal recovery did not publish the authoritative winner exactly once");
    dispose(opposite);

    const matching = await makePair("recovery-matching-terminal");
    finishInjectedTurn(matching, "white", "white", () => {
      removeSide(matching.host, "black");
      removeSide(matching.guest, "black");
    });
    await matching.guestOnline.flush();
    await matching.hostOnline.flush();
    await matching.guestOnline.flush();
    assertCondition(JSON.stringify(matching.results.host) === '["white"]' &&
      JSON.stringify(matching.results.guest) === '["white"]' &&
      matching.results.restored === 0 && matching.results.errors.length === 0,
      "Matching terminal hash did not publish exactly one confirmed result");
    dispose(matching);

    const delayed = await makePair("recovery-delayed-snapshot");
    delayed.wire.guest.beforeDeliver = payload => {
      if (payload.kind === "stateRequest") delayed.wire.host.deferMessages = true;
    };
    finishInjectedTurn(delayed, null, null, () => removeSide(delayed.guest, "white", true));
    await delayed.guestOnline.flush();
    await delayed.hostOnline.flush();
    await delayed.guestOnline.flush();
    assertCondition(delayed.wire.host.log.some(entry => entry.payload.kind === "stateSnapshot"),
      "Delayed snapshot was not requested over the transport");
    const next = delayed.guestOnline.queueLocalLaunch(createScriptedRequest(delayed.guest, 1));
    assertCondition(next.accepted, "New guest turn was blocked before delayed recovery arrived");
    const before = await stateHash.capturePhysicsStateHash(delayed.guest.physicsRuntime);
    const beforeDesync = delayed.guestOnline.desyncCount;
    delayed.wire.host.flushDeferred();
    await delayed.guestOnline.flush();
    const after = await stateHash.capturePhysicsStateHash(delayed.guest.physicsRuntime);
    assertCondition(before.sha256 === after.sha256 && delayed.guestOnline.nextTurnIndex === 1 &&
      delayed.guestOnline.activeTurn?.turnIndex === 1 && delayed.guestOnline.desyncCount === beforeDesync &&
      delayed.results.restored === 0 && delayed.results.errors.length === 0,
      "Old requested snapshot rewound an active newer turn");
    dispose(delayed);

    const rejected = await makePair("recovery-async-failure");
    rejected.wire.host.beforeDeliver = payload => {
      if (payload.kind === "stateSnapshot") payload.pieces[0].p[0] += 0.25;
    };
    finishInjectedTurn(rejected, null, null, () => removeSide(rejected.guest, "white", true));
    await rejected.guestOnline.flush();
    await rejected.hostOnline.flush();
    await Promise.allSettled([rejected.guestOnline.flush()]);
    await Promise.resolve();
    assertCondition(rejected.results.errors.length === 1 && rejected.results.errors[0] instanceof Error &&
      !rejected.guestOnline.active && rejected.results.restored === 0,
      "Async snapshot verification failure did not report exactly once");
    dispose(rejected);
    const closing = await makePair("recovery-close-pending");
    closing.wire.guest.beforeDeliver = payload => {
      if (payload.kind === "stateRequest") closing.wire.host.deferMessages = true;
    };
    closing.wire.host.beforeDeliver = payload => {
      if (payload.kind === "stateSnapshot") payload.pieces[0].p[0] += 0.25;
    };
    finishInjectedTurn(closing, null, null, () => removeSide(closing.guest, "white", true));
    await closing.guestOnline.flush();
    await closing.hostOnline.flush();
    closing.wire.host.flushDeferred();
    // The user leaves after receipt, before asynchronous hash verification.
    closing.guestOnline.close();
    await Promise.allSettled([closing.guestOnline.flush()]);
    await Promise.resolve();
    assertCondition(closing.results.errors.length === 0 && closing.results.guest.length === 0 &&
      !closing.guestOnline.active,
      "Pending recovery reopened an error/result UI after the user closed the room");
    dispose(closing);
    console.log("[pass] authoritative terminal callbacks, delayed snapshot gating, async verification failure");
  }
  const revision = "polyhaven-2026-10-28";
  for (const kind of ["ready", "resume"]) {
    const base = { kind, matchId: "name-check", side: "black", turnIndex: 0, stateHash: "a".repeat(64) };
    assertCondition(online.parseOnlineMessage({ ...base, displayName: "  ＣＧPlayer  " }).displayName === "CGPlayer", `${kind} valid name normalization failed`);
    for (const displayName of [undefined, null, {}, "x".repeat(81), "x".repeat(21), "A\nB", "A\u202eB", " "]) {
      assertCondition(online.parseOnlineMessage({ ...base, displayName }).displayName === undefined, `${kind} invalid or absent name was accepted`);
    }
  }
  for (const kind of ["ready", "resume"]) {
    const base = { kind, matchId: "version-check", side: "black", turnIndex: 0, stateHash: "a".repeat(64) };
    for (const bad of [null, 42, {}, "x".repeat(65), "bad revision"]) {
      let rejected = false;
      try { online.parseOnlineMessage({ ...base, physicsRevision: bad }); }
      catch { rejected = true; }
      assertCondition(rejected, `${kind} accepted malformed physics revision`);
    }
    assertCondition(online.parseOnlineMessage(base).physicsRevision === undefined, `${kind} legacy revision was not retained as missing`);
    assertCondition(online.parseOnlineMessage({ ...base, physicsRevision: revision }).physicsRevision === revision, `${kind} matching revision was not parsed`);
    for (const remoteRevision of [undefined, "different-physics-revision"]) {
      const pair = createFakeTransportPair();
      const fakeTurn = { sceneRuntime: { controls: { enabled: true } }, phase: "ready" };
      const peer = online.createOnlineRuntime(pair.host, fakeTurn, null, "white", {}, { matchId: "version-check" });
      const waiting = peer.waitUntilReady().then(() => null, error => error);
      pair.guest.send({ ...base, physicsRevision: remoteRevision });
      const error = await waiting;
      assertCondition(error instanceof Error && /update|reload|업데이트|새로고침/i.test(error.message), `${kind} mismatch lacked update/reload guidance`);
      assertCondition(!peer.active && !pair.host.connected, `${kind} mismatch left connection active`);
      peer.close();
    }
  }
  console.log("[pass] ready/resume physics revision parser and legacy/mismatch rejection");
  {
    const pair = createFakeTransportPair();
    const fakeTurn = { sceneRuntime: { controls: { enabled: true } }, phase: "ready" };
    const failures = [];
    const peer = online.createOnlineRuntime(pair.host, fakeTurn, null, "white", {
      onProtocolError: error => failures.push(error),
    });
    pair.guest.send({ kind: "invalid-protocol-kind" });
    pair.guest.send({ kind: "invalid-protocol-kind" });
    let restarted = false;
    try { peer.startMatch(); restarted = true; } catch {}
    assertCondition(failures.length === 1 && failures[0] instanceof Error &&
      !restarted && !peer.active && fakeTurn.phase === "match-over" && !fakeTurn.sceneRuntime.controls.enabled,
      "Fatal protocol callback was not exactly once after input stopped");
    peer.close();
    console.log("[pass] fatal protocol callback once and input disabled");
  }
  if (!process.argv.includes("--compat-only")) {
  {
    // 단절 직전 한쪽에서만 탈락한 말이 다음 대국의 충돌 순서에 영향을 주면 안 된다.
    const a = await createMatchRuntime(modules, meta);
    const b = await createMatchRuntime(modules, meta);
    const launch = (peer, request) => {
      assertCondition(turn.queueTurnLaunch(peer.turnRuntime, request).accepted, "충돌 검증용 발사 거절");
      return settleSingle(modules, peer);
    };
    const fullShot = (i) => ({ ...createScriptedRequest(a, i), normalizedPower: 1 });
    const hash = async peer => (await stateHash.capturePhysicsStateHash(peer.physicsRuntime)).sha256;
    launch(a, fullShot(0));
    assertCondition(a.physicsRuntime.pieces.size < b.physicsRuntime.pieces.size, "단절 직전 탈락 재현 실패");
    for (const peer of [a, b]) resetMatchRuntime(modules, meta, peer);
    assertCondition(await hash(a) === await hash(b), "새 대국 초기 해시 불일치");
    for (let i = 0; i < 3; i++) {
      const request = fullShot(i);
      const stepsA = launch(a, request);
      const stepsB = launch(b, request);
      assertCondition(stepsA === stepsB && await hash(a) === await hash(b),
        `이전 대국의 탈락 이력에 따라 ${i + 1}번째 발사 결과가 달라짐 (${stepsA}/${stepsB} step)`);
    }
    for (const peer of [a, b]) peer.physicsRuntime.world.free();
    console.log("[pass] fresh online match after asymmetric eliminations");
  }
  const host = await createMatchRuntime(modules, meta);
  const guest = await createMatchRuntime(modules, meta);
  const transports = createFakeTransportPair();
  const resignedEvents = [];
  let resumed = 0;
  const testClock = seconds => ({
    remainingSeconds: seconds,
    syncOpponentClock(value) { this.remainingSeconds = value; },
  });
  const hostClock = testClock(12.25), guestClock = testClock(19.5);
  let hostBanner = "classic", guestBanner = "plain";
  let verifiedGuestBanner = "banner_cosmic_knight", bannerLookups = 0;
  const hostOnline = online.createOnlineRuntime(
    transports.host,
    host.turnRuntime,
    null,
    "white",
    {
      turnClock: hostClock,
      onResigned: (side) => resignedEvents.push(`host:${side}`),
      onReconnected: () => resumed++,
    },
    { getLocalBannerTheme: () => hostBanner, resolveOpponentBanner: async () => { bannerLookups++; return verifiedGuestBanner; } },
  );
  const guestOnline = online.createOnlineRuntime(
    transports.guest,
    guest.turnRuntime,
    null,
    "black",
    {
      turnClock: guestClock,
      onResigned: (side) => resignedEvents.push(`guest:${side}`),
      onReconnected: () => resumed++,
    },
    { getLocalBannerTheme: () => guestBanner },
  );
  for (const kind of ["ready", "resume"]) {
    const base = { kind, matchId: "banner-check", side: "white", turnIndex: 0, stateHash: "a".repeat(64), physicsRevision: revision };
    for (const theme of ["classic", "slate", "forest", "plain", "banner_cosmic_knight", "banner_crimson_sun", "banner_hidden_myeongnyang"]) assertCondition(online.parseOnlineMessage({...base, bannerTheme: theme}).bannerTheme === theme, "배너 파싱 실패");
    for (const theme of [undefined, null, "unknown", {}, "<script>"]) assertCondition(online.parseOnlineMessage({...base, bannerTheme: theme}).bannerTheme === "classic", "누락/잘못된 배너 기본값 실패");
  }
  let recoveryDiagnostics = null;
  transports.guest.beforeDeliver = (payload) => {
    if (payload.kind !== "stateRequest") {
      return;
    }
    recoveryDiagnostics = {
      sourceSnapshot: online.createOnlineStateSnapshot(
        host.turnRuntime,
        payload.turnIndex,
      ),
      canonicalSnapshot: null,
      hostBeforeApply: captureRecoveryBodies(host),
      hostBeforeDelivery: null,
      guestBeforeApply: null,
      guestAfterApply: null,
    };
  };
  transports.host.beforeDeliver = (payload) => {
    if (payload.kind !== "stateSnapshot") {
      return;
    }
    assertCondition(
      recoveryDiagnostics !== null,
      "stateRequest보다 stateSnapshot이 먼저 전달됐습니다.",
    );
    recoveryDiagnostics.canonicalSnapshot = payload;
    recoveryDiagnostics.hostBeforeDelivery =
      captureRecoveryBodies(host);
    recoveryDiagnostics.guestBeforeApply =
      captureRecoveryBodies(guest);
  };
  transports.host.afterDeliver = (payload) => {
    if (
      payload.kind === "stateSnapshot" &&
      recoveryDiagnostics !== null
    ) {
      recoveryDiagnostics.guestAfterApply =
        captureRecoveryBodies(guest);
    }
  };
  hostOnline.startMatch();
  guestOnline.startMatch();
  await Promise.all([
    hostOnline.waitUntilReady(),
    guestOnline.waitUntilReady(),
  ]);
  assertCondition(hostOnline.opponentBannerTheme === "banner_cosmic_knight" && guestOnline.opponentBannerTheme === "classic", "양쪽의 서로 다른 배너가 교환되지 않았습니다.");

  assertCondition(hostOnline.opponentDisplayName === undefined && guestOnline.opponentDisplayName === undefined, "legacy peers must retain the generic opponent name");
  const blockedRequest = createScriptedRequest(guest, 0);
  const blocked = guestOnline.queueLocalLaunch(blockedRequest);
  assertCondition(
    !blocked.accepted &&
      guest.turnRuntime.pendingLaunch === null,
    `상대 백 턴에 흑 로컬 발사가 차단되지 않았습니다: ${JSON.stringify(blocked)}`,
  );
  console.log(
    `[통과 c] 턴 소유권: guest=black, current=white, accepted=${blocked.accepted}, reason=${blocked.reason}`,
  );

  // A reliable channel may deliver a pre-cut shot before the new ping round trip.
  const links = [transports.host, transports.guest];
  const signal = state => links.forEach(link => link.stateHandlers.forEach(handler => handler(state)));
  const reconnect = (owner, request) => {
    const before = resumed;
    signal("disconnected");
    signal("connected");
    hostOnline.update(performance.now());
    guestOnline.update(performance.now());
    transports.host.deliver({ kind: "pong", t: 0 });
    assertCondition(!hostOnline.active && !guestOnline.active && resumed === before &&
      !owner.queueLocalLaunch(request, "timeout").accepted, "복구 확인 전 자동 발사 또는 조기 재개");
    for (const link of links) link.flushDeferred();
    for (const link of links) link.deferMessages = false;
    for (const link of links) link.flushDeferred();
    assertCondition(hostOnline.active && guestOnline.active && resumed === before + 2,
      "양쪽의 같은 채널 복구 알림이 한 번씩 발생하지 않았습니다.");
  };
  for (const link of links) link.deferMessages = true;
  reconnect(hostOnline, createScriptedRequest(host, 0));
  hostOnline.update(performance.now());
  assertCondition(guestClock.remainingSeconds === 12.25, "재연결 직후 백의 남은 시간 동기화 실패");
  const sample = { matchId: hostOnline.matchId, turnIndex: 0, seconds: 1 };
  transports.guest.deliver({ kind: "ping", t: 1, clock: sample });
  for (const clock of [undefined, { ...sample, matchId: "other" }, { ...sample, turnIndex: 2 },
    ...[-1, 20.1, NaN, "3"].map(seconds => ({ ...sample, seconds }))]) {
    transports.host.deliver({ kind: "ping", t: 2, clock });
  }
  assertCondition(hostClock.remainingSeconds === 12.25 && guestClock.remainingSeconds === 12.25,
    "내 시간 또는 다른 대국·턴·잘못된 시간 보호 실패");
  const settleSteps = [];
  let recoveryTurn = null;
  let recoverySleeping = false;
  let recoveryMeasurement = null;
  for (let turnIndex = 0; turnIndex < 10; turnIndex += 1) {
    const localRuntime =
      host.turnRuntime.currentSide === "white"
        ? host
        : guest;
    const localOnline =
      host.turnRuntime.currentSide === "white"
        ? hostOnline
        : guestOnline;
    const request = createScriptedRequest(
      localRuntime,
      turnIndex,
    );
    if (turnIndex < 2) for (const link of links) link.deferMessages = true;
    const queued = localOnline.queueLocalLaunch(request);
    assertCondition(
      queued.accepted,
      `${turnIndex}번 온라인 로컬 발사가 거절됐습니다: ${queued.reason}`,
    );
    if (turnIndex < 2) reconnect(localOnline, request);
    settleSteps.push(
      settlePair(
        modules,
        host,
        guest,
        hostOnline,
        guestOnline,
      ),
    );
    await Promise.all([
      hostOnline.flush(),
      guestOnline.flush(),
    ]);

    if (turnIndex === 0) {
      guestClock.remainingSeconds = 17.5;
      hostOnline.update(performance.now());
      assertCondition(hostClock.remainingSeconds === 17.5, "흑의 남은 시간 pong 동기화 실패");
      console.log("[pass] online owner clock on reconnect, invalid samples and side change");
    }
    if (turnIndex === 4) {
      const diverged =
        guest.physicsRuntime.pieces.get("white-rook-a1");
      assertCondition(
        diverged !== undefined,
        "의도적 발산 대상 white-rook-a1이 없습니다.",
      );
      const position = diverged.body.translation();
      diverged.body.setTranslation(
        {
          x: position.x + 0.03125,
          y: position.y,
          z: position.z,
        },
        false,
      );
      diverged.body.sleep();
    }

    const hostState =
      await stateHash.capturePhysicsStateHash(
        host.physicsRuntime,
      );
    const guestState =
      await stateHash.capturePhysicsStateHash(
        guest.physicsRuntime,
      );
    if (turnIndex === 4) {
      assertCondition(
        hostState.sha256 !== guestState.sha256,
        "의도적 발산이 다음 턴 전 상태 해시에 반영되지 않았습니다.",
      );
    } else {
      assertCondition(
        hostState.sha256 === guestState.sha256,
        `${turnIndex}번 턴 뒤 두 최종 상태 해시가 다릅니다: ${hostState.sha256} != ${guestState.sha256}`,
      );
    }
    if (
      guestOnline.lastEvent.includes("스냅샷 복구 완료")
    ) {
      recoveryTurn = turnIndex;
      recoverySleeping = [
        ...guest.physicsRuntime.pieces.values(),
      ].every((binding) => binding.body.isSleeping());
      assertCondition(
        recoveryDiagnostics !== null &&
          recoveryDiagnostics.guestAfterApply !== null &&
          guestOnline.lastHashComparison !== null,
        "스냅샷 복구 진단값이 수집되지 않았습니다.",
      );
      const hostIds =
        recoveryDiagnostics.hostBeforeDelivery.pieces.map(
          (piece) => piece.id,
        );
      const guestIds =
        recoveryDiagnostics.guestBeforeApply.pieces.map(
          (piece) => piece.id,
        );
      const guestAfterApply =
        recoveryDiagnostics.guestAfterApply;
      recoveryMeasurement = {
        hostCount: hostIds.length,
        guestCount: guestIds.length,
        hostOnly: hostIds.filter(
          (id) => !guestIds.includes(id),
        ),
        guestOnly: guestIds.filter(
          (id) => !hostIds.includes(id),
        ),
        preGuestHash:
          guestOnline.lastHashComparison.guestHash,
        authoritativeHostHash:
          guestOnline.lastHashComparison.hostHash,
        postHostHash: hostState.sha256,
        postGuestHash: guestState.sha256,
        awakeAfter: guestAfterApply.pieces.filter(
          (piece) => !piece.sleeping,
        ),
        movingAfter: guestAfterApply.pieces.filter(
          (piece) =>
            piece.linearSpeed > 0 ||
            piece.angularSpeed > 0,
        ),
        hostPoseDelta: compareSnapshotBodies(
          recoveryDiagnostics.sourceSnapshot,
          recoveryDiagnostics.hostBeforeDelivery,
        ),
        canonicalHostPoseDelta: compareSnapshotBodies(
          recoveryDiagnostics.canonicalSnapshot,
          recoveryDiagnostics.hostBeforeDelivery,
        ),
        guestPoseDelta: compareSnapshotBodies(
          recoveryDiagnostics.canonicalSnapshot,
          guestAfterApply,
        ),
        turnStepsBetweenApplyAndCapture:
          guestAfterApply.step -
          recoveryDiagnostics.guestBeforeApply.step,
      };
    }
  }

  const finalHost =
    await stateHash.capturePhysicsStateHash(
      host.physicsRuntime,
    );
  const finalGuest =
    await stateHash.capturePhysicsStateHash(
      guest.physicsRuntime,
    );
  assertCondition(
    finalHost.sha256 === finalGuest.sha256 &&
      hostOnline.nextTurnIndex === 10 &&
      guestOnline.nextTurnIndex === 10,
    `10턴 최종 동기화 실패: ${finalHost.sha256} != ${finalGuest.sha256}`,
  );
  assertCondition(
    recoveryTurn === 5 &&
      hostOnline.desyncCount === 1 &&
      guestOnline.desyncCount === 1 &&
      recoverySleeping,
    `스냅샷 복구 결과가 예상과 다릅니다: recoveryTurn=${recoveryTurn}, hostDesync=${hostOnline.desyncCount}, guestDesync=${guestOnline.desyncCount}`,
  );
  assertCondition(
    recoveryMeasurement !== null &&
      recoveryMeasurement.hostOnly.length === 0 &&
      recoveryMeasurement.guestOnly.length === 0 &&
      recoveryMeasurement.awakeAfter.length === 0 &&
      recoveryMeasurement.movingAfter.length === 0 &&
      recoveryMeasurement.postHostHash ===
        recoveryMeasurement.postGuestHash &&
      // 이미 정규화된 자세라면 호스트가 추가로 움직일 필요는 없다.
      // 양측이 전송된 정규화 스냅샷과 일치하고 의도한 발산을 복구했는지 검사한다.
      recoveryMeasurement.preGuestHash !== recoveryMeasurement.postGuestHash &&
      recoveryMeasurement.canonicalHostPoseDelta.movedPieces === 0 &&
      recoveryMeasurement.guestPoseDelta.movedPieces === 0 &&
      recoveryMeasurement.turnStepsBetweenApplyAndCapture === 0,
    `스냅샷 정규화 진단이 예상과 다릅니다: ${JSON.stringify(recoveryMeasurement)}`,
  );

  const combinedLog = [
    ...transports.host.log,
    ...transports.guest.log,
  ];
  const firstReady = combinedLog.find(
    (entry) => entry.payload.kind === "ready",
  )?.payload;
  const firstTurn = combinedLog.find(
    (entry) =>
      entry.payload.kind === "turn" &&
      entry.payload.turnIndex === 0,
  )?.payload;
  const firstHash = combinedLog.find(
    (entry) =>
      entry.payload.kind === "turnHash" &&
      entry.payload.turnIndex === 0,
  )?.payload;
  const recoverySnapshot = combinedLog.find(
    (entry) => entry.payload.kind === "stateSnapshot",
  )?.payload;
  const recoveryRequest = combinedLog.find(
    (entry) => entry.payload.kind === "stateRequest",
  )?.payload;
  assertCondition(
    firstReady !== undefined &&
    firstTurn !== undefined &&
      firstHash !== undefined &&
      recoveryRequest !== undefined &&
      recoverySnapshot !== undefined,
    "프로토콜 크기 측정 메시지를 찾지 못했습니다.",
  );
  console.log(
    `[통과 a] 두 실제 월드 10턴 최종 해시 일치: ${finalHost.sha256}, settleSteps=${settleSteps.join(",")}`,
  );
  console.log(
    `[통과 b] 의도적 발산→스냅샷 복구: recoveryTurn=${recoveryTurn}, host/guest desync=1/1, living=${recoveryMeasurement.hostCount}/${recoveryMeasurement.guestCount}, idDiff=${recoveryMeasurement.hostOnly.length + recoveryMeasurement.guestOnly.length}, sleeping=${guest.physicsRuntime.pieces.size}/${guest.physicsRuntime.pieces.size}, awake=${recoveryMeasurement.awakeAfter.length}, moving=${recoveryMeasurement.movingAfter.length}, poseMovesAfterApply=${recoveryMeasurement.guestPoseDelta.movedPieces}, stepsAfterApply=${recoveryMeasurement.turnStepsBetweenApplyAndCapture}, normalized=${recoveryMeasurement.hostPoseDelta.changed[0]?.id ?? "unchanged"}:Δq=${recoveryMeasurement.hostPoseDelta.maxRotationDelta}, hashes=${recoveryMeasurement.preGuestHash}/${recoveryMeasurement.authoritativeHostHash}/${recoveryMeasurement.postGuestHash}`,
  );
  console.log(
    `[프로토콜] ready=${measureMessageBytes(firstReady)} bytes ${JSON.stringify(firstReady)}`,
  );
  console.log(
    `[프로토콜] turn=${measureMessageBytes(firstTurn)} bytes ${JSON.stringify(firstTurn)}`,
  );
  console.log(
    `[프로토콜] turnHash=${measureMessageBytes(firstHash)} bytes ${JSON.stringify(firstHash)}`,
  );
  console.log(
    `[프로토콜] stateRequest=${measureMessageBytes(recoveryRequest)} bytes ${JSON.stringify(recoveryRequest)}`,
  );
  console.log(
    `[프로토콜] stateSnapshot=${measureMessageBytes(recoverySnapshot)} bytes, pieces=${recoverySnapshot.pieces.length}`,
  );

  transports.host.close();
  assertCondition(
    !hostOnline.active &&
      !guestOnline.active &&
      !hostOnline.queueLocalLaunch(
        createScriptedRequest(host, 10),
      ).accepted,
    "끊김 뒤 양쪽 입력이 차단되지 않았습니다.",
  );
  hostBanner = "forest"; guestBanner = "classic"; verifiedGuestBanner = "classic";
  const resumedTransports = createFakeTransportPair();
  await Promise.all([
    hostOnline.replaceTransport(resumedTransports.host),
    guestOnline.replaceTransport(resumedTransports.guest),
  ]);
  assertCondition(hostOnline.opponentBannerTheme === "classic" && guestOnline.opponentBannerTheme === "forest", "재접속 때 배너가 갱신되지 않았습니다.");
  console.log("PASS banner sync: two peers, distinct themes, reconnect, old/invalid payload fallback");
  const resumedHost =
    await stateHash.capturePhysicsStateHash(host.physicsRuntime);
  const resumedGuest =
    await stateHash.capturePhysicsStateHash(guest.physicsRuntime);
  assertCondition(
    hostOnline.active &&
      guestOnline.active &&
      resumedHost.sha256 === resumedGuest.sha256,
    "동일 턴 재연결 뒤 해시 또는 활성 상태가 복구되지 않았습니다.",
  );
  console.log(
    `[통과 d] 끊김 통합·동일 턴 재연결: active=true/true, hash=${resumedHost.sha256}`,
  );

  // 앞선 의도적 스냅샷 발산 시험의 솔버 이력이 섞이지 않은 새 두 월드에서 실제 꼬리 복구만 검증한다.
  const tailHost = await createMatchRuntime(modules, meta);
  const tailGuest = await createMatchRuntime(modules, meta);
  const tailInitialTransports = createFakeTransportPair();
  const tailHostOnline = online.createOnlineRuntime(
    tailInitialTransports.host,
    tailHost.turnRuntime,
    null,
    "white",
  );
  const tailGuestOnline = online.createOnlineRuntime(
    tailInitialTransports.guest,
    tailGuest.turnRuntime,
    null,
    "black",
  );
  tailHostOnline.startMatch();
  tailGuestOnline.startMatch();
  await Promise.all([
    tailHostOnline.waitUntilReady(),
    tailGuestOnline.waitUntilReady(),
  ]);
  for (let turnIndex = 0; turnIndex < 4; turnIndex += 1) {
    const localRuntime =
      tailHost.turnRuntime.currentSide === "white"
        ? tailHost
        : tailGuest;
    const localOnline =
      tailHost.turnRuntime.currentSide === "white"
        ? tailHostOnline
        : tailGuestOnline;
    const queued = localOnline.queueLocalLaunch(
      createScriptedRequest(localRuntime, turnIndex),
    );
    assertCondition(
      queued.accepted,
      `꼬리 복구 사전 ${turnIndex}번 발사가 거절됐습니다: ${queued.reason}`,
    );
    settlePair(
      modules,
      tailHost,
      tailGuest,
      tailHostOnline,
      tailGuestOnline,
    );
    await Promise.all([
      tailHostOnline.flush(),
      tailGuestOnline.flush(),
    ]);
  }

  // 방장 백 턴 입력과 해시만 유실시킨 채 방장 월드를 정상 정착시켜,
  // 좌표 강제 되감기 없이 참가자가 실제 물리 이력을 보존한 한 턴 뒤처짐을 만든다.
  tailInitialTransports.host.dropKinds.add("turn");
  tailInitialTransports.host.dropKinds.add("turnHash");
  const behindStartTurn = tailHostOnline.nextTurnIndex;
  assertCondition(
    behindStartTurn % 2 === 0 &&
      tailHost.turnRuntime.currentSide === "white",
    `실제 한 턴 뒤처짐은 방장 백 턴에서 시작해야 합니다: turn=${behindStartTurn}, side=${tailHost.turnRuntime.currentSide}`,
  );
  const hostOnlyLaunch = tailHostOnline.queueLocalLaunch(
    createScriptedRequest(tailHost, behindStartTurn),
  );
  assertCondition(
    hostOnlyLaunch.accepted,
    `방장 단독 발사가 거절됐습니다: ${hostOnlyLaunch.reason}`,
  );
  const hostOnlySteps = settleSingle(modules, tailHost);
  await tailHostOnline.flush();
  assertCondition(
    tailHostOnline.nextTurnIndex === behindStartTurn + 1 &&
      tailGuestOnline.nextTurnIndex === behindStartTurn,
    `실제 참가자 한 턴 뒤처짐 생성 실패: host=${tailHostOnline.nextTurnIndex}, guest=${tailGuestOnline.nextTurnIndex}`,
  );
  tailInitialTransports.host.close();
  const hostAheadTransports = createFakeTransportPair();
  await Promise.all([
    tailHostOnline.replaceTransport(hostAheadTransports.host),
    tailGuestOnline.replaceTransport(hostAheadTransports.guest),
  ]);
  const hostAheadHost =
    await stateHash.capturePhysicsStateHash(tailHost.physicsRuntime);
  const hostAheadGuest =
    await stateHash.capturePhysicsStateHash(tailGuest.physicsRuntime);
  assertCondition(
    tailGuestOnline.nextTurnIndex === behindStartTurn + 1 &&
      tailGuest.turnRuntime.currentSide === "black" &&
      hostAheadHost.sha256 === hostAheadGuest.sha256 &&
      tailGuestOnline.lastResumeReplayMatched === true,
    `방장 선행 실제 기록 재생이 실패했습니다: guestTurn=${tailGuestOnline.nextTurnIndex}, side=${tailGuest.turnRuntime.currentSide}, replayMatched=${tailGuestOnline.lastResumeReplayMatched}, event=${tailGuestOnline.lastEvent}`,
  );
  const tailDesyncBefore = Math.max(
    tailHostOnline.desyncCount,
    tailGuestOnline.desyncCount,
  );
  for (
    let turnIndex = behindStartTurn + 1;
    turnIndex < behindStartTurn + 5;
    turnIndex += 1
  ) {
    const localRuntime =
      tailHost.turnRuntime.currentSide === "white"
        ? tailHost
        : tailGuest;
    const localOnline =
      tailHost.turnRuntime.currentSide === "white"
        ? tailHostOnline
        : tailGuestOnline;
    const queued = localOnline.queueLocalLaunch(
      createScriptedRequest(localRuntime, turnIndex),
    );
    assertCondition(
      queued.accepted,
      `꼬리 복구 뒤 ${turnIndex}번 발사가 거절됐습니다: ${queued.reason}`,
    );
    settlePair(
      modules,
      tailHost,
      tailGuest,
      tailHostOnline,
      tailGuestOnline,
    );
    await Promise.all([
      tailHostOnline.flush(),
      tailGuestOnline.flush(),
    ]);
  }
  const tailPostHost =
    await stateHash.capturePhysicsStateHash(tailHost.physicsRuntime);
  const tailPostGuest =
    await stateHash.capturePhysicsStateHash(tailGuest.physicsRuntime);
  assertCondition(
    tailPostHost.sha256 === tailPostGuest.sha256 &&
      tailHostOnline.desyncCount === tailDesyncBefore &&
      tailGuestOnline.desyncCount === tailDesyncBefore,
    `실제 꼬리 재생 뒤 4수 동기화 실패: hostDesync=${tailHostOnline.desyncCount}, guestDesync=${tailGuestOnline.desyncCount}, comparison=${JSON.stringify(tailGuestOnline.lastHashComparison)}`,
  );
  console.log(
    `[통과 f] 실제 방장 단독 ${behindStartTurn}번 턴→꼬리 재생→후속 4수: replayMatched=true, hostOnlySteps=${hostOnlySteps}, hash=${tailPostHost.sha256}, desync=${tailHostOnline.desyncCount}/${tailGuestOnline.desyncCount}`,
  );

  const guestAheadTarget = tailHostOnline.nextTurnIndex;
  hostAheadTransports.guest.dropKinds.add("turn");
  assertCondition(tailGuestOnline.queueLocalLaunch(createScriptedRequest(tailGuest, guestAheadTarget)).accepted,
    "단절 직전 흑 단독 발사 실패");
  settleSingle(modules, tailGuest);
  await tailGuestOnline.flush();
  hostAheadTransports.host.close();
  const guestAheadTransports = createFakeTransportPair();
  await Promise.all([
    tailHostOnline.replaceTransport(guestAheadTransports.host),
    tailGuestOnline.replaceTransport(guestAheadTransports.guest),
  ]);
  const guestAheadHost =
    await stateHash.capturePhysicsStateHash(tailHost.physicsRuntime);
  const guestAheadGuest =
    await stateHash.capturePhysicsStateHash(tailGuest.physicsRuntime);
  assertCondition(
    tailGuestOnline.nextTurnIndex === guestAheadTarget &&
      tailGuest.turnRuntime.currentSide ===
        (guestAheadTarget % 2 === 0 ? "white" : "black") &&
      guestAheadHost.sha256 === guestAheadGuest.sha256 &&
      tailGuestOnline.lastEvent.includes("방장 상태로 재개"),
    `참가자 선행 되감기가 실패했습니다: guestTurn=${tailGuestOnline.nextTurnIndex}, side=${tailGuest.turnRuntime.currentSide}, event=${tailGuestOnline.lastEvent}`,
  );
  console.log(
    `[통과 g] 참가자 선행 턴 되감기: guest ${guestAheadTarget + 1}→host ${guestAheadTarget}`,
  );
  // 복원한 턴 시작 해시와 다시 발사한 턴의 종료 해시를 비교하면 불필요한 보정이 발생한다.
  const retry = { ...createScriptedRequest(tailGuest, guestAheadTarget), normalizedPower: 0.02 };
  assertCondition(tailGuestOnline.queueLocalLaunch(retry).accepted, "복원 후 흑 발사 실패");
  settleSingle(modules, tailGuest);
  await tailGuestOnline.flush();
  assertCondition(tailGuestOnline.turnLog.at(-1)?.normalizedPower === retry.normalizedPower &&
    guestAheadTransports.guest.log.filter(e => e.payload.kind === "stateRequest").length === 1,
    "미확정 발사 기록이 남았거나 방장 정착 전 이전 해시로 보정을 요청했습니다.");
  tailHostOnline.update(performance.now());
  settleSingle(modules, tailHost);
  await Promise.all([tailHostOnline.flush(), tailGuestOnline.flush()]);
  assertCondition(tailGuestOnline.lastHashComparison?.turnIndex === guestAheadTarget &&
    tailGuestOnline.lastHashComparison.matched, "복원 후 발사 해시 불일치");
  tailHostOnline.close();
  tailGuestOnline.close();
  tailHost.physicsRuntime.world.free();
  tailGuest.physicsRuntime.world.free();

  hostOnline.resign("white");
  hostOnline.update(performance.now() + 10_000);
  guestOnline.update(performance.now() + 10_000);
  assertCondition(
    resignedEvents.includes("host:white") &&
      resignedEvents.includes("guest:white") &&
      !hostOnline.active &&
      !guestOnline.active &&
      host.turnRuntime.phase === "match-over" &&
      guest.turnRuntime.phase === "match-over" &&
      !hostOnline.queueLocalLaunch(
        createScriptedRequest(host, 10),
      ).accepted,
    `백 기권 결과가 양쪽에 전달되지 않았습니다: ${resignedEvents.join(",")}`,
  );
  console.log(
    `[통과 e] 백 기권 양쪽 전달: ${resignedEvents.join(",")}`,
  );
  guestOnline.resign("black");
  assertCondition(
    resignedEvents.includes("host:black") &&
      resignedEvents.includes("guest:black"),
    `흑 기권 결과가 양쪽에 전달되지 않았습니다: ${resignedEvents.join(",")}`,
  );
  console.log("[통과 h] 흑 기권 양쪽 전달");

  hostOnline.close();
  guestOnline.close();

  // 실제 참가자 창 종료처럼 런타임·물리 월드를 폐기한 뒤 빈 새 게스트가 전체 기록을 받는 경로를 검증한다.
  const freshHost = await createMatchRuntime(modules, meta);
  const firstFreshGuest = await createMatchRuntime(modules, meta);
  const freshInitialTransports = createFakeTransportPair();
  const freshMatchId = "online-check-fresh-rejoin";
  const freshHostOnline = online.createOnlineRuntime(
    freshInitialTransports.host,
    freshHost.turnRuntime,
    null,
    "white",
    {},
    { matchId: freshMatchId },
  );
  const firstFreshGuestOnline = online.createOnlineRuntime(
    freshInitialTransports.guest,
    firstFreshGuest.turnRuntime,
    null,
    "black",
    {},
    { matchId: freshMatchId },
  );
  freshHostOnline.startMatch();
  firstFreshGuestOnline.startMatch();
  await Promise.all([
    freshHostOnline.waitUntilReady(),
    firstFreshGuestOnline.waitUntilReady(),
  ]);
  for (let turnIndex = 0; turnIndex < 6; turnIndex += 1) {
    const localRuntime =
      freshHost.turnRuntime.currentSide === "white"
        ? freshHost
        : firstFreshGuest;
    const localOnline =
      freshHost.turnRuntime.currentSide === "white"
        ? freshHostOnline
        : firstFreshGuestOnline;
    const queued = localOnline.queueLocalLaunch(
      createScriptedRequest(localRuntime, turnIndex),
    );
    assertCondition(
      queued.accepted,
      `새 참가자 검증 ${turnIndex}번 발사가 거절됐습니다: ${queued.reason}`,
    );
    settlePair(
      modules,
      freshHost,
      firstFreshGuest,
      freshHostOnline,
      firstFreshGuestOnline,
    );
    await Promise.all([
      freshHostOnline.flush(),
      firstFreshGuestOnline.flush(),
    ]);
  }
  firstFreshGuestOnline.close();
  firstFreshGuest.physicsRuntime.world.free();
  assertCondition(
    !freshHostOnline.active,
    "기존 참가자 런타임 폐기 뒤 방장이 끊김 상태가 되지 않았습니다.",
  );
  const recreatedGuest = await createMatchRuntime(modules, meta);
  const freshResumeTransports = createFakeTransportPair();
  const recreatedGuestOnline = online.createOnlineRuntime(
    freshResumeTransports.guest,
    recreatedGuest.turnRuntime,
    null,
    "black",
    {},
    { matchId: freshMatchId },
  );
  recreatedGuestOnline.startMatch({ rejoining: true });
  await Promise.all([
    freshHostOnline.replaceTransport(
      freshResumeTransports.host,
    ),
    recreatedGuestOnline.waitUntilReady(),
  ]);
  await Promise.all([
    freshHostOnline.flush(),
    recreatedGuestOnline.flush(),
  ]);
  const freshHostState =
    await stateHash.capturePhysicsStateHash(
      freshHost.physicsRuntime,
    );
  const recreatedGuestState =
    await stateHash.capturePhysicsStateHash(
      recreatedGuest.physicsRuntime,
    );
  assertCondition(
    freshHostOnline.nextTurnIndex === 6 &&
      recreatedGuestOnline.nextTurnIndex === 6 &&
      freshHost.turnRuntime.currentSide === "white" &&
      recreatedGuest.turnRuntime.currentSide === "white" &&
      freshHostState.sha256 === recreatedGuestState.sha256 &&
      recreatedGuestOnline.turnLog.length === 6 &&
      recreatedGuestOnline.lastResumeReplayMatched === true &&
      freshHostOnline.lastResumeTransferBytes > 0,
    `빈 새 참가자 전체 기록 복구 실패: hostTurn=${freshHostOnline.nextTurnIndex}, guestTurn=${recreatedGuestOnline.nextTurnIndex}, hostSide=${freshHost.turnRuntime.currentSide}, guestSide=${recreatedGuest.turnRuntime.currentSide}, turns=${recreatedGuestOnline.turnLog.length}, replayMatched=${recreatedGuestOnline.lastResumeReplayMatched}, bytes=${freshHostOnline.lastResumeTransferBytes}`,
  );
  console.log(
    `[통과 i] 6턴 뒤 참가자 완전 폐기→빈 새 참가자 전체 복구: hash=${freshHostState.sha256}, turns=${recreatedGuestOnline.turnLog.length}, bytes=${freshHostOnline.lastResumeTransferBytes}`,
  );

  const desyncBeforePostResumeTurns = Math.max(
    freshHostOnline.desyncCount,
    recreatedGuestOnline.desyncCount,
  );
  for (let turnIndex = 6; turnIndex < 10; turnIndex += 1) {
    const localRuntime =
      freshHost.turnRuntime.currentSide === "white"
        ? freshHost
        : recreatedGuest;
    const localOnline =
      freshHost.turnRuntime.currentSide === "white"
        ? freshHostOnline
        : recreatedGuestOnline;
    const queued = localOnline.queueLocalLaunch(
      createScriptedRequest(localRuntime, turnIndex),
    );
    assertCondition(
      queued.accepted,
      `새 참가자 후속 ${turnIndex}번 발사가 거절됐습니다: ${queued.reason}`,
    );
    settlePair(
      modules,
      freshHost,
      recreatedGuest,
      freshHostOnline,
      recreatedGuestOnline,
    );
    await Promise.all([
      freshHostOnline.flush(),
      recreatedGuestOnline.flush(),
    ]);
  }
  const postResumeHost =
    await stateHash.capturePhysicsStateHash(
      freshHost.physicsRuntime,
    );
  const postResumeGuest =
    await stateHash.capturePhysicsStateHash(
      recreatedGuest.physicsRuntime,
    );
  assertCondition(
    postResumeHost.sha256 === postResumeGuest.sha256 &&
      freshHostOnline.nextTurnIndex === 10 &&
      recreatedGuestOnline.nextTurnIndex === 10 &&
      freshHostOnline.desyncCount ===
        desyncBeforePostResumeTurns &&
      recreatedGuestOnline.desyncCount ===
        desyncBeforePostResumeTurns,
    `새 참가자 재개 뒤 4수의 원시 동기화가 유지되지 않았습니다: hostDesync=${freshHostOnline.desyncCount}, guestDesync=${recreatedGuestOnline.desyncCount}, comparison=${JSON.stringify(recreatedGuestOnline.lastHashComparison)}`,
  );
  console.log(
    `[통과 j] 새 참가자 재개 뒤 4수 원시 동기화: hash=${postResumeHost.sha256}, desync=${freshHostOnline.desyncCount}/${recreatedGuestOnline.desyncCount}`,
  );

  freshHostOnline.terminate();
  const terminatedLaunch = freshHostOnline.queueLocalLaunch(
    createScriptedRequest(freshHost, 10),
  );
  assertCondition(
    !freshHostOnline.active &&
      freshHost.turnRuntime.phase === "match-over" &&
      !terminatedLaunch.accepted &&
      terminatedLaunch.reason ===
        "온라인 대국이 이미 종료되었습니다.",
    `연결 단절 무효 종료 뒤 발사가 차단되지 않았습니다: ${JSON.stringify(terminatedLaunch)}`,
  );
  console.log(
    `[통과 k] 연결 단절 무효 종료: active=${freshHostOnline.active}, phase=${freshHost.turnRuntime.phase}, launchAccepted=${terminatedLaunch.accepted}`,
  );
  freshHostOnline.close();
  recreatedGuestOnline.close();
  freshHost.physicsRuntime.world.free();
  recreatedGuest.physicsRuntime.world.free();

  const acceptedRematch = await createRematchCheckPair(
    modules,
    meta,
    "accept",
  );
  const acceptedPreviousMatchId =
    acceptedRematch.hostOnline.matchId;
  acceptedRematch.hostOnline.offerRematch();
  assertCondition(
    acceptedRematch.guestOnline.getRematchStatus().phase ===
      "incoming",
    "재대결 요청이 참가자에게 incoming으로 도착하지 않았습니다.",
  );
  acceptedRematch.guestOnline.respondRematch(true);
  await flushRematchPair(acceptedRematch);
  const acceptedInitialHost =
    await stateHash.capturePhysicsStateHash(
      acceptedRematch.host.physicsRuntime,
    );
  const acceptedInitialGuest =
    await stateHash.capturePhysicsStateHash(
      acceptedRematch.guest.physicsRuntime,
    );
  const acceptedInitialLogLengths = [
    acceptedRematch.hostOnline.turnLog.length,
    acceptedRematch.guestOnline.turnLog.length,
  ];
  assertCondition(
    acceptedRematch.hostOnline.active &&
      acceptedRematch.guestOnline.active &&
      acceptedRematch.hostOnline.opponentDisplayName === "GuestName" &&
      acceptedRematch.guestOnline.opponentDisplayName === "HostName" &&
      acceptedRematch.hostOnline.matchId !==
        acceptedPreviousMatchId &&
      acceptedRematch.hostOnline.matchId ===
        acceptedRematch.guestOnline.matchId &&
      acceptedRematch.hostOnline.nextTurnIndex === 0 &&
      acceptedRematch.guestOnline.nextTurnIndex === 0 &&
      acceptedInitialHost.sha256 ===
        acceptedInitialGuest.sha256 &&
      acceptedRematch.counters.hostPrepared === 1 &&
      acceptedRematch.counters.guestPrepared === 1 &&
      acceptedInitialLogLengths[0] === 0 &&
      acceptedInitialLogLengths[1] === 0 &&
      acceptedRematch.hostOnline.lastResumeReplayMatched === null &&
      acceptedRematch.guestOnline.lastResumeReplayMatched === null,
    `재대결 수락 뒤 턴 0 준비가 다릅니다: id=${acceptedRematch.hostOnline.matchId}/${acceptedRematch.guestOnline.matchId}, turn=${acceptedRematch.hostOnline.nextTurnIndex}/${acceptedRematch.guestOnline.nextTurnIndex}, prepared=${acceptedRematch.counters.hostPrepared}/${acceptedRematch.counters.guestPrepared}`,
  );
  for (let turnIndex = 0; turnIndex < 4; turnIndex += 1) {
    const localRuntime =
      acceptedRematch.host.turnRuntime.currentSide === "white"
        ? acceptedRematch.host
        : acceptedRematch.guest;
    const localOnline =
      acceptedRematch.host.turnRuntime.currentSide === "white"
        ? acceptedRematch.hostOnline
        : acceptedRematch.guestOnline;
    const queued = localOnline.queueLocalLaunch(
      createScriptedRequest(localRuntime, turnIndex),
    );
    assertCondition(
      queued.accepted,
      `재대결 뒤 ${turnIndex}번 발사가 거절됐습니다: ${queued.reason}`,
    );
    settlePair(
      modules,
      acceptedRematch.host,
      acceptedRematch.guest,
      acceptedRematch.hostOnline,
      acceptedRematch.guestOnline,
    );
    await Promise.all([
      acceptedRematch.hostOnline.flush(),
      acceptedRematch.guestOnline.flush(),
    ]);
  }
  const acceptedFinalHost =
    await stateHash.capturePhysicsStateHash(
      acceptedRematch.host.physicsRuntime,
    );
  const acceptedFinalGuest =
    await stateHash.capturePhysicsStateHash(
      acceptedRematch.guest.physicsRuntime,
    );
  assertCondition(
    acceptedFinalHost.sha256 === acceptedFinalGuest.sha256 &&
      acceptedRematch.hostOnline.desyncCount === 0 &&
      acceptedRematch.guestOnline.desyncCount === 0 &&
      acceptedRematch.hostOnline.nextTurnIndex === 4 &&
      acceptedRematch.guestOnline.nextTurnIndex === 4,
    `재대결 뒤 4수 동기화 실패: hash=${acceptedFinalHost.sha256}/${acceptedFinalGuest.sha256}, desync=${acceptedRematch.hostOnline.desyncCount}/${acceptedRematch.guestOnline.desyncCount}`,
  );
  console.log(
    `[통과 l] 재대결 요청→수락: matchId=${acceptedRematch.hostOnline.matchId}, active=${acceptedRematch.hostOnline.active}/${acceptedRematch.guestOnline.active}, turn=0→4, freshLog=${acceptedInitialLogLengths.join("/")}, initialHash=${acceptedInitialHost.sha256}, finalHash=${acceptedFinalHost.sha256}, desync=0/0`,
  );
  closeRematchPair(acceptedRematch);

  const declinedRematch = await createRematchCheckPair(
    modules,
    meta,
    "decline",
  );
  const declinedMatchId = declinedRematch.hostOnline.matchId;
  declinedRematch.hostOnline.offerRematch();
  declinedRematch.guestOnline.respondRematch(false);
  assertCondition(
    declinedRematch.hostOnline.matchId === declinedMatchId &&
      declinedRematch.guestOnline.matchId === declinedMatchId &&
      declinedRematch.host.turnRuntime.phase === "match-over" &&
      declinedRematch.guest.turnRuntime.phase === "match-over" &&
      declinedRematch.hostOnline.getRematchStatus().phase ===
        "declined" &&
      declinedRematch.counters.hostPrepared === 0 &&
      declinedRematch.counters.guestPrepared === 0,
    "재대결 거절 뒤 이전 결과나 매치 ID가 보존되지 않았습니다.",
  );
  declinedRematch.hostOnline.offerRematch();
  const secondOffer =
    declinedRematch.guestOnline.getRematchStatus();
  assertCondition(
    secondOffer.phase === "incoming" &&
      secondOffer.offerId === "white-2",
    `거절 뒤 두 번째 요청이 열리지 않았습니다: ${JSON.stringify(secondOffer)}`,
  );
  declinedRematch.hostOnline.cancelRematch();
  console.log(
    `[통과 m] 재대결 거절: matchId=${declinedMatchId} 유지, phase=match-over/match-over, 두 번째 offerId=white-2`,
  );
  closeRematchPair(declinedRematch);

  for (const failure of ["reject", "hash"]) {
    const pair = await createRematchCheckPair(modules, meta, `failed-${failure}`);
    pair.counters.guestFailure = failure;
    let releaseHost;
    if (failure === "reject") {
      pair.counters.hostGate = new Promise(resolve => { releaseHost = resolve; });
    }
    pair.hostOnline.offerRematch();
    pair.guestOnline.respondRematch(true);
    if (releaseHost) await pair.guestOnline.flush();
    else await flushRematchPair(pair);
    assertCondition(
      !pair.hostOnline.active && !pair.guestOnline.active &&
      pair.hostOnline.getRematchStatus().phase === "failed" &&
      pair.guestOnline.getRematchStatus().phase === "failed",
      `${failure}: both peers must return to failed match-over state`,
    );
    if (releaseHost) {
      pair.counters.hostGate = null;
      releaseHost();
      await flushRematchPair(pair);
      assertCondition(!pair.hostOnline.localReady && pair.hostOnline.getRematchStatus().phase === "failed",
        'Late preparation callback changed the failed match');
    }
    const failedMatchId = pair.hostOnline.matchId;
    const staleReady = pair.transports.host.log.find(entry =>
      entry.payload.kind === "ready" && entry.payload.matchId === failedMatchId,
    )?.payload;
    if (staleReady) pair.transports.host.deliver(staleReady);
    assertCondition(!pair.guestOnline.active && pair.guestOnline.getRematchStatus().phase === "failed",
      `${failure}: stale ready activated failed match`);
    pair.counters.guestFailure = null;
    pair.guestOnline.offerRematch();
    pair.hostOnline.respondRematch(true);
    await flushRematchPair(pair);
    assertCondition(pair.hostOnline.active && pair.guestOnline.active &&
      pair.hostOnline.matchId === pair.guestOnline.matchId &&
      pair.hostOnline.matchId !== failedMatchId &&
      pair.counters.hostStarted === 1 && pair.counters.guestStarted === 1,
      `${failure}: same connection retry did not start exactly once`);
    closeRematchPair(pair);
  }

  const simultaneousRematch = await createRematchCheckPair(
    modules,
    meta,
    "simultaneous",
  );
  simultaneousRematch.transports.host.deferMessages = true;
  simultaneousRematch.transports.guest.deferMessages = true;
  simultaneousRematch.hostOnline.offerRematch();
  simultaneousRematch.guestOnline.offerRematch();
  simultaneousRematch.transports.host.deferMessages = false;
  simultaneousRematch.transports.guest.deferMessages = false;
  simultaneousRematch.transports.host.flushDeferred();
  simultaneousRematch.transports.guest.flushDeferred();
  await flushRematchPair(simultaneousRematch);
  const simultaneousHostHash =
    await stateHash.capturePhysicsStateHash(
      simultaneousRematch.host.physicsRuntime,
    );
  const simultaneousGuestHash =
    await stateHash.capturePhysicsStateHash(
      simultaneousRematch.guest.physicsRuntime,
    );
  assertCondition(
    simultaneousRematch.hostOnline.matchId ===
      "rematch-check-simultaneous-rematch-white-1" &&
      simultaneousRematch.guestOnline.matchId ===
        "rematch-check-simultaneous-rematch-white-1" &&
      simultaneousRematch.hostOnline.nextTurnIndex === 0 &&
      simultaneousRematch.guestOnline.nextTurnIndex === 0 &&
      simultaneousHostHash.sha256 ===
        simultaneousGuestHash.sha256 &&
      simultaneousRematch.counters.hostPrepared === 1 &&
      simultaneousRematch.counters.guestPrepared === 1 &&
      simultaneousRematch.counters.hostStarted === 1 &&
      simultaneousRematch.counters.guestStarted === 1,
    `동시 재대결 요청이 하나의 방장 요청으로 합쳐지지 않았습니다: id=${simultaneousRematch.hostOnline.matchId}/${simultaneousRematch.guestOnline.matchId}, prepared=${simultaneousRematch.counters.hostPrepared}/${simultaneousRematch.counters.guestPrepared}, started=${simultaneousRematch.counters.hostStarted}/${simultaneousRematch.counters.guestStarted}`,
  );
  console.log(
    `[통과 n] 동시 재대결 요청: winnerOffer=white-1, matchId=${simultaneousRematch.hostOnline.matchId}, reset=1/1, turn=0, hash=${simultaneousHostHash.sha256}`,
  );
  closeRematchPair(simultaneousRematch);

  const disconnectedRematch = await createRematchCheckPair(
    modules,
    meta,
    "disconnect",
  );
  const disconnectedMatchId =
    disconnectedRematch.hostOnline.matchId;
  disconnectedRematch.transports.host.close();
  disconnectedRematch.hostOnline.terminate();
  let disconnectReason = "";
  try {
    disconnectedRematch.hostOnline.offerRematch();
  } catch (error) {
    disconnectReason =
      error instanceof Error ? error.message : String(error);
  }
  assertCondition(
    disconnectReason ===
      "상대 연결이 끊겨 재대결을 요청할 수 없습니다." &&
      disconnectedRematch.hostOnline.matchId ===
        disconnectedMatchId &&
      disconnectedRematch.counters.hostPrepared === 0 &&
      disconnectedRematch.counters.guestPrepared === 0,
    `단절 종료 뒤 재대결이 명확히 거절되지 않았습니다: reason=${disconnectReason}, id=${disconnectedRematch.hostOnline.matchId}`,
  );
  console.log(
    `[통과 o] 연결 단절 종료 뒤 재대결 거절: reason="${disconnectReason}", newMatch=false`,
  );
  closeRematchPair(disconnectedRematch);
  }
} finally {
  await vite.close();
}
