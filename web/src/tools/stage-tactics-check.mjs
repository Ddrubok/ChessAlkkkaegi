import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../..", import.meta.url));
const vite = await createServer({ root, configFile: false, logLevel: "error", appType: "custom", server: { middlewareMode: true, hmr: false } });
const quiet = console.info;
console.info = () => {};
try {
  const [layout, stage, physics, config, launch, metaUpgrades, ai] = await Promise.all([
    vite.ssrLoadModule("/src/layout.ts"), vite.ssrLoadModule("/src/stage.ts"),
    vite.ssrLoadModule("/src/physics.ts"), vite.ssrLoadModule("/src/config.ts"),
    vite.ssrLoadModule("/src/launch.ts"), vite.ssrLoadModule("/src/meta.ts"), vite.ssrLoadModule("/src/ai.ts"),
  ]);
  const meta = JSON.parse(await readFile(new URL("../../public/assets/chess-set.meta.json", import.meta.url), "utf8"));
  const permanentUpgrades = metaUpgrades.createDefaultPermanentUpgrades();
  permanentUpgrades.playerSizeLevel = 1;
  const cards = [
    ["plain", undefined, undefined],
    ["giant", { sizeGrade: 0, weightGrade: 0, forceGrade: 0, giantPawn: true, proneStart: false, picksSoFar: 1 }, undefined],
    ["prone", { sizeGrade: 0, weightGrade: 0, forceGrade: 0, giantPawn: false, proneStart: true, picksSoFar: 1 }, undefined],
    ["size+permanent", { sizeGrade: 4, weightGrade: 0, forceGrade: 0, giantPawn: false, proneStart: false, picksSoFar: 4 }, permanentUpgrades],
  ];
  const changed = new Map([[5, [["white-pawn-c2", "e3"]]], [7, [["white-pawn-d2", "d3"], ["white-pawn-e2", "e3"]]], [10, [["white-pawn-d2", "d3"], ["white-pawn-e2", "e3"], ["white-pawn-f2", "f3"]]]]);
  const original = new Map(layout.PIECE_INSTANCES.map(piece => [piece.id, piece]));
  for (const stageNumber of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    for (const [label, runCards, permanentUpgrades] of cards) {
      const options = { gameMode: "stage", stageNumber, runCards, permanentUpgrades };
      const selected = stage.selectStageSpawnInstances(layout.PIECE_INSTANCES, options);
      const base = stageNumber <= 4 ? [0, 6, 8, 8, 12][stageNumber] : stageNumber === 5 ? 20 : stageNumber === 6 ? 24 : 32;
      const removedByGiant = stageNumber === 1 ? 1 : stageNumber === 2 ? 1 : stageNumber === 3 ? 1 : stageNumber === 4 ? 2 : stageNumber === 5 ? 1 : stageNumber === 6 ? 2 : 4;
      const count = base - (runCards?.giantPawn ? removedByGiant : 0);
      assert.equal(selected.length, count, `S${stageNumber} ${label} count`);
      assert.equal(new Set(selected.map(piece => piece.id)).size, count, `S${stageNumber} ${label} ids`);
      if (changed.has(stageNumber)) {
        const moves = changed.get(stageNumber);
        for (const [id, square] of moves) {
          const moved = selected.find(piece => piece.id === id);
          if (moved) assert.equal(`${moved.startingSquare.file}${moved.startingSquare.rank}`, square);
        }
        for (const piece of selected) if (!moves.some(([id]) => id === piece.id)) assert.deepEqual(piece.startingSquare, original.get(piece.id).startingSquare);
      }
      const runtime = await physics.createPhysicsRuntime(meta, layout.PIECE_INSTANCES, stage.computeStageBoardHalfExtent(meta.cellSize, "stage", stageNumber), options);
      assert.equal(runtime.pieces.size, count);
      if (changed.has(stageNumber)) {
        runtime.world.step();
        const pieces = [...runtime.pieces.values()];
        const obstacles = [...runtime.breakableWalls.values(), ...runtime.pinballObstacles.values()];
        const penetrations = [];
        const inspect = (left, right, name) => runtime.world.contactPair(left, right, manifold => {
          for (let index = 0; index < manifold.numContacts(); index++) {
            if (manifold.contactDist(index) < -0.001) penetrations.push(name);
          }
        });
        for (let left = 0; left < pieces.length; left++) {
          for (let right = left + 1; right < pieces.length; right++) inspect(pieces[left].collider, pieces[right].collider, `${pieces[left].instance.id}/${pieces[right].instance.id}`);
          for (const obstacle of obstacles) inspect(pieces[left].collider, obstacle.collider, `${pieces[left].instance.id}/${obstacle.definition.id}`);
        }
        assert.deepEqual(penetrations, [], `S${stageNumber} ${label} initial penetrations`);
      }
      physics.preSettlePhysics(runtime);
      const lost = [...runtime.pieces.values()].filter(binding => binding.body.translation().y < config.FALL_OUT_Y);
      assert.deepEqual(lost.map(binding => binding.instance.id), [], `S${stageNumber} ${label} spawn loss`);
      runtime.world.free();
    }
    console.log(`S${stageNumber}: 4 card variants settled; expected counts and ids preserved`);
  }
  for (const mode of ["weekly", "online", "hotseat", "tutorial", "puzzle"]) {
    for (const stageNumber of changed.keys()) {
      assert.deepEqual(stage.selectStageSpawnInstances(layout.PIECE_INSTANCES, { gameMode: mode, stageNumber }), layout.PIECE_INSTANCES);
    }
  }
  const custom = layout.PIECE_INSTANCES.slice(0, 2);
  assert.deepEqual(stage.selectStageSpawnInstances(custom, { gameMode: "stage", stageNumber: 10 }), custom);

  async function shot(name, pieces, strikeOffset) {
    const options = { gameMode: "stage", stageNumber: 5 };
    const runtime = await physics.createPhysicsRuntime(meta, pieces, stage.computeStageBoardHalfExtent(meta.cellSize, "stage", 5), options);
    physics.preSettlePhysics(runtime);
    const bishop = runtime.pieces.get("white-bishop-c1");
    const start = { ...bishop.body.translation() };
    const power = 0.42;
    const { direction, targetSpeed } = launch.computeLaunchKinematics({ gameMode: "stage", pieceType: "Bishop", normalizedPower: power, direction: new Vector3(0, 0, 1), maxLaunchSpeed: config.MAX_LAUNCH_SPEED });
    const impulse = bishop.body.mass() * targetSpeed;
    bishop.body.enableCcd(true);
    bishop.body.applyImpulseAtPoint({ x: direction.x * impulse, y: 0, z: direction.z * impulse }, { x: start.x + strikeOffset, y: start.y, z: start.z }, true);
    if (strikeOffset) bishop.body.applyTorqueImpulse({ x: 0, y: strikeOffset * direction.z * impulse * (config.BISHOP_SPIN_TORQUE_MULTIPLIER - 1), z: 0 }, true);
    let maxZ = start.z;
    let contacted = false;
    let friendlyContact = false;
    let targetStep = null;
    for (let step = 0; step < 360; step++) {
      runtime.world.step();
      maxZ = Math.max(maxZ, bishop.body.translation().z);
      runtime.world.contactPair(bishop.collider, runtime.pieces.get("white-pawn-c2").collider, manifold => { if (manifold.numSolverContacts() > 0) friendlyContact = true; });
      runtime.world.contactPair(bishop.collider, runtime.pieces.get("black-pawn-c7").collider, manifold => { if (manifold.numSolverContacts() > 0) { contacted = true; targetStep ??= step; } });
    }
    const end = { ...bishop.body.translation() };
    runtime.world.free();
    console.log(`${name}: bishop start=(${start.x.toFixed(3)},${start.z.toFixed(3)}) power=${power} speed=${targetSpeed.toFixed(3)} maxZ=${maxZ.toFixed(3)} end=(${end.x.toFixed(3)},${end.z.toFixed(3)}) friendly-contact=${friendlyContact} black-c7-contact=${contacted} target-step=${targetStep}`);
    return { maxZ, contacted, friendlyContact, targetStep };
  }
  const before = layout.PIECE_INSTANCES.filter(piece => piece.type !== "Pawn" || "cf".includes(piece.startingSquare.file));
  const baseline = await shot("S5 before", before, 0);
  const after = await shot("S5 after", layout.PIECE_INSTANCES, 0);
  assert.equal(baseline.friendlyContact, true, "old Bishop lane must hit the friendly c-pawn");
  assert.equal(after.friendlyContact, false, "opened Bishop lane must avoid the friendly c-pawn");
  assert.equal(after.contacted, true, "opened Bishop lane should reach the opposing c-pawn");
  assert.ok(after.targetStep < baseline.targetStep, "opened Bishop lane should reach c7 sooner");
  const spin = await shot("S5 after spin", layout.PIECE_INSTANCES, 0.02);
  assert.ok(spin.contacted && !spin.friendlyContact, "off-center shot has a clear path to c7");
  assert.ok(spin.maxZ > 0, "off-center Bishop spin should traverse the open lane");
  for (const [stageNumber, pieceId, targetId, power] of [
    [7, "white-pawn-d2", "black-pawn-d7", 0.35],
    [10, "white-pawn-f2", "black-pawn-f7", 0.35],
  ]) {
    const options = { gameMode: "stage", stageNumber };
    const runtime = await physics.createPhysicsRuntime(meta, layout.PIECE_INSTANCES, stage.computeStageBoardHalfExtent(meta.cellSize, "stage", stageNumber), options);
    physics.preSettlePhysics(runtime);
    const piece = runtime.pieces.get(pieceId);
    const target = runtime.pieces.get(targetId);
    const start = { ...piece.body.translation() };
    const { direction, targetSpeed } = launch.computeLaunchKinematics({ gameMode: "stage", pieceType: "Pawn", normalizedPower: power, direction: new Vector3(0, 0, 1), maxLaunchSpeed: config.MAX_LAUNCH_SPEED });
    piece.body.enableCcd(true);
    piece.body.applyImpulse({ x: direction.x * piece.body.mass() * targetSpeed, y: 0, z: direction.z * piece.body.mass() * targetSpeed }, true);
    let maxZ = start.z;
    let contacted = false;
    for (let step = 0; step < 240; step++) {
      runtime.world.step();
      maxZ = Math.max(maxZ, piece.body.translation().z);
      runtime.world.contactPair(piece.collider, target.collider, manifold => { if (manifold.numSolverContacts() > 0) contacted = true; });
    }
    const end = { ...piece.body.translation() };
    console.log(`S${stageNumber} pawn route: start=(${start.x.toFixed(3)},${start.z.toFixed(3)}) power=${power} speed=${targetSpeed.toFixed(3)} maxZ=${maxZ.toFixed(3)} end=(${end.x.toFixed(3)},${end.z.toFixed(3)}) target-contact=${contacted}`);
    assert.ok(maxZ > start.z + meta.cellSize, `S${stageNumber} advanced pawn has a usable forward launch`);
    assert.ok(contacted, `S${stageNumber} advanced pawn should contact ${targetId}`);
    assert.ok(end.y >= config.FALL_OUT_Y, `S${stageNumber} opening pawn survives the measured recovery route`);
    runtime.world.free();
  }
  for (const aimX of [-0.04, 0, 0.04]) {
    const options = { gameMode: "stage", stageNumber: 1 };
    const runtime = await physics.createPhysicsRuntime(meta, layout.PIECE_INSTANCES, stage.computeStageBoardHalfExtent(meta.cellSize, "stage", 1), options);
    physics.preSettlePhysics(runtime);
    const fire = (id, direction, power) => {
      const binding = runtime.pieces.get(id);
      const shot = launch.computeLaunchKinematics({ ...options, pieceType: "Pawn", normalizedPower: power,
        direction: new Vector3(direction.x, 0, direction.z), maxLaunchSpeed: config.MAX_LAUNCH_SPEED,
        speedMultiplier: binding.instance.side === "black" ? stage.computeStageAiSpeedMultiplier(options) : 1 });
      binding.body.enableCcd(true);
      binding.body.applyImpulse({ x: shot.direction.x * binding.body.mass() * shot.targetSpeed,
        y: 0, z: shot.direction.z * binding.body.mass() * shot.targetSpeed }, true);
      for (let step = 0; step < 480; step++) runtime.world.step();
      for (const [pieceId, piece] of runtime.pieces) if (piece.body.translation().y < config.FALL_OUT_Y) {
        runtime.world.removeRigidBody(piece.body); runtime.pieces.delete(pieceId);
      }
    };
    fire("white-pawn-d2", { x: aimX, z: 1 }, 0.38);
    const survivingBlack = [...runtime.pieces.values()].filter(piece => piece.instance.side === "black");
    assert.equal(survivingBlack.length, 1, "S1 center shot removes two black pawns");
    const positions = [...runtime.pieces.values()].map(piece => ({ id: piece.instance.id, side: piece.instance.side, pawn: piece.instance.type === "Pawn",
      x: piece.body.translation().x, z: piece.body.translation().z }));
    const decision = ai.decideAiShot(positions, meta.cellSize, 0, 1);
    for (const mode of ["weekly", "tutorial"]) {
      assert.ok(ai.decideAiShot(positions, meta.cellSize, 0, 1, {}, mode).power >= config.AI_BASE_POWER_MIN);
    }
    assert.equal(decision.pieceId, survivingBlack[0].instance.id);
    assert.ok(runtime.pieces.has(decision.targetPieceId), "S1 reply targets a surviving white pawn");
    fire(decision.pieceId, decision.direction, decision.power);
    assert.ok(runtime.pieces.has(decision.pieceId), "S1 last black pawn survives its reply");
    if (aimX === 0) assert.ok(!runtime.pieces.has("white-pawn-d2"), "S1 reply reaches the nearby white pawn");
    console.log(`S1 first shot x=${aimX} and reply: power=${decision.power}, black survives`);
    runtime.world.free();
  }
  console.log("PASS stage tactics: route, spawns, cards, modes");
} finally {
  console.info = quiet;
  await vite.close();
}
