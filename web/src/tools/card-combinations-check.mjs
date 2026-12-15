// Run from web: node --import ./src/tools/headless-browser-env.mjs ./src/tools/card-combinations-check.mjs
// Fixed stage layouts, real Rapier bodies, player shot, settlement, then enemy countershot.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Object3D, Scene, Vector3 } from "three";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../..", import.meta.url));
const vite = await createServer({ root, configFile: false, logLevel: "error", appType: "custom", server: { middlewareMode: true, hmr: false } });
const savedInfo = console.info;
console.info = () => {};
const round = n => +n.toFixed(3);
const variants = [
  ["none", {}], ["force", { forceGrade: 2 }], ["weight", { weightGrade: 2 }],
  ["size", { sizeGrade: 2 }], ["force+weight", { forceGrade: 2, weightGrade: 2 }],
  ["size+weight", { sizeGrade: 2, weightGrade: 2 }],
  ["giantPawn+force", { giantPawn: true, forceGrade: 2 }],
  ["proneStart", { proneStart: true }],
];
try {
  const [layout, stage, physics, config, turn, cards, metaUpgrades] = await Promise.all([
    vite.ssrLoadModule("/src/layout.ts"), vite.ssrLoadModule("/src/stage.ts"),
    vite.ssrLoadModule("/src/physics.ts"), vite.ssrLoadModule("/src/config.ts"),
    vite.ssrLoadModule("/src/turn.ts"), vite.ssrLoadModule("/src/cards.ts"),
    vite.ssrLoadModule("/src/meta.ts"),
  ]);
  const meta = JSON.parse(await readFile(new URL("../../public/assets/chess-set.meta.json", import.meta.url), "utf8"));
  const permanentUpgrades = metaUpgrades.createDefaultPermanentUpgrades();
  function nearest(runtime, side) {
    const own = [...runtime.pieces.values()].filter(p => p.instance.side === side);
    const other = [...runtime.pieces.values()].filter(p => p.instance.side !== side);
    return own.flatMap(piece => other.map(target => ({ piece, target, distance: Math.hypot(
      piece.body.translation().x - target.body.translation().x,
      piece.body.translation().z - target.body.translation().z,
    ) }))).sort((a, b) => a.distance - b.distance || a.piece.instance.id.localeCompare(b.piece.instance.id) || a.target.instance.id.localeCompare(b.target.instance.id))[0];
  }
  function overlapErrors(runtime) {
    const pieces = [...runtime.pieces.values()];
    const errors = [];
    for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
      runtime.world.contactPair(pieces[i].collider, pieces[j].collider, manifold => {
        for (let k = 0; k < manifold.numContacts(); k++)
          if (manifold.contactDist(k) < -0.005) errors.push([pieces[i].instance.id, pieces[j].instance.id, round(manifold.contactDist(k))]);
      });
    }
    return errors;
  }
  function shot(runtime, turns, side, power, runCards, title, offset = 0) {
    assert.equal(turns.currentSide, side, `${title} turn side`);
    assert.equal(turns.phase, "ready", `${title} turn ready`);
    const pair = nearest(runtime, side);
    assert.ok(pair, `${title} opposing pair`);
    const from = pair.piece.body.translation(), to = pair.target.body.translation();
    const direct = new Vector3(to.x - from.x, 0, to.z - from.z).normalize();
    const direction = new Vector3(to.x - from.x - direct.z * offset, 0,
      to.z - from.z + direct.x * offset).normalize();
    const point = pair.piece.body.worldCom();
    const before = turn.countRemainingPieces(turns);
    const multiplier = side === "white" ? cards.computePlayerLaunchSpeedMultiplier(
      "stage", runCards, metaUpgrades.computePermanentForceBonus(permanentUpgrades, pair.piece.instance.type),
    ) : 1;
    const mass = pair.piece.body.mass();
    const accepted = turn.queueTurnLaunch(turns, { pieceId: pair.piece.instance.id, direction,
      normalizedPower: power, applicationPoint: point, speedMultiplier: multiplier });
    assert.ok(accepted.accepted, `${title}: ${accepted.reason}`);
    let steps = 0, maxSpin = 0, minCenterDistance = Infinity, contacts = 0;
    const limit = Math.ceil((config.MAX_SETTLE_SECONDS + 8) / config.FIXED_STEP);
    while (turns.phase === "settling" && steps < limit) {
      turn.applyPendingLaunchBeforeStep(turns);
      runtime.world.step();
      const launcher = runtime.pieces.get(pair.piece.instance.id);
      if (launcher) {
        maxSpin = Math.max(maxSpin, Math.hypot(...Object.values(launcher.body.angvel())));
        const target = runtime.pieces.get(pair.target.instance.id);
        if (target) {
          const a = launcher.body.translation(), b = target.body.translation();
          minCenterDistance = Math.min(minCenterDistance, Math.hypot(a.x - b.x, a.z - b.z));
          runtime.world.contactPair(launcher.collider, target.collider, manifold => {
            if (manifold.numSolverContacts() > 0) contacts++;
          });
        }
      }
      turn.updateTurnAfterStep(turns, config.FIXED_STEP);
      steps++;
    }
    assert.ok(steps < limit, `${title} settlement timeout`);
    assert.ok([...runtime.pieces.values()].every(p => {
      const x = p.body.translation(), v = p.body.linvel(), w = p.body.angvel();
      return [...Object.values(x), ...Object.values(v), ...Object.values(w)].every(Number.isFinite);
    }), `${title} nonfinite body`);
    const after = turn.countRemainingPieces(turns);
    return { piece: pair.piece.instance.id, target: pair.target.instance.id, power, offset,
      mass: round(mass), multiplier: round(multiplier), initialSpeed: round(turns.lastLaunchInitialSpeed),
      steps, contacts, minCenterDistance: round(minCenterDistance), maxSpin: round(maxSpin),
      enemyRemoved: before[side === "white" ? "black" : "white"] - after[side === "white" ? "black" : "white"],
      ownRemoved: before[side] - after[side], after };
  }
  async function runPair(stageNumber, power, name, picks, offset = 0) {
    const runCards = { ...cards.createRunCardState(), ...picks };
    runCards.picksSoFar = runCards.sizeGrade + runCards.weightGrade + runCards.forceGrade + Number(runCards.giantPawn) + Number(runCards.proneStart);
    const options = { gameMode: "stage", stageNumber, runCards, permanentUpgrades };
    const runtime = await physics.createPhysicsRuntime(meta, layout.PIECE_INSTANCES,
      stage.computeStageBoardHalfExtent(meta.cellSize, "stage", stageNumber), options);
    try {
      runtime.world.step();
      const overlaps = overlapErrors(runtime);
      assert.deepEqual(overlaps, [], `S${stageNumber} ${name} initial overlap`);
      const pre = physics.preSettlePhysics(runtime);
      const scene = new Scene(), pieceMeshes = new Map();
      for (const piece of runtime.pieces.values()) {
        const mesh = new Object3D();
        mesh.position.copy(piece.body.translation());
        scene.add(mesh); pieceMeshes.set(piece.instance.id, mesh);
      }
      const turns = turn.createTurnRuntime(runtime, { scene, pieceMeshes, controls: { enabled: true } },
        { maxLaunchSpeed: config.MAX_LAUNCH_SPEED, strikeHeightRatio: config.STRIKE_HEIGHT_RATIO }, meta.cellSize);
      turn.setTurnGameMode(turns, "stage");
      const initial = turn.countRemainingPieces(turns);
      assert.equal(initial.white + initial.black, runtime.pieces.size, `S${stageNumber} ${name} count`);
      const white = shot(runtime, turns, "white", power, runCards, `S${stageNumber} ${name} white`, offset);
      const black = turns.phase === "ready" && turns.currentSide === "black"
        ? shot(runtime, turns, "black", 0.68, runCards, `S${stageNumber} ${name} black`) : null;
      return { stage: stageNumber, name, power, initial, preSteps: pre.steps,
        white, black, final: turn.countRemainingPieces(turns), phase: turns.phase };
    } finally { runtime.world.free(); }
  }
  const results = [];
  for (const stageNumber of [5, 10]) for (const power of [0.48, 0.82]) for (const [name, picks] of variants) {
    results.push(await runPair(stageNumber, power, name, picks));
  }
  for (const plain of results.filter(row => row.name === "none")) {
    const find = name => results.find(row => row.stage === plain.stage && row.power === plain.power && row.name === name);
    const heavy = find("weight").white;
    const fast = find("force").white;
    const combined = find("force+weight").white;
    assert.ok(heavy.mass > plain.white.mass && heavy.initialSpeed === plain.white.initialSpeed);
    assert.ok(fast.initialSpeed > plain.white.initialSpeed && fast.mass === plain.white.mass);
    assert.equal(combined.initialSpeed, fast.initialSpeed);
    assert.equal(combined.mass, heavy.mass);
    assert.ok(find("size+weight").white.mass > heavy.mass);
    assert.ok(find("giantPawn+force").initial.white < plain.initial.white);
    assert.equal(find("giantPawn+force").white.initialSpeed, fast.initialSpeed);
    assert.equal(find("proneStart").initial.white, plain.initial.white);
  }
  const equalPickBuilds = [
    ["force4", { forceGrade: 4 }], ["weight4", { weightGrade: 4 }],
    ["size4", { sizeGrade: 4 }],
    ["force2weight2", { forceGrade: 2, weightGrade: 2 }],
    ["force2size2", { forceGrade: 2, sizeGrade: 2 }],
    ["weight2size2", { weightGrade: 2, sizeGrade: 2 }],
    ["force2weight1size1", { forceGrade: 2, weightGrade: 1, sizeGrade: 1 }],
  ];
  const comparisons = [];
  for (const stageNumber of [5, 10]) for (const power of [0.48, 0.82])
    for (const offset of [-0.12, 0, 0.12]) for (const [name, picks] of equalPickBuilds) {
      const pair = await runPair(stageNumber, power, name, picks, offset);
      comparisons.push({ ...pair, offset });
    }
  savedInfo(JSON.stringify({ method: "Real stage Rapier at 120 Hz; same closest-pair targeting, power and lateral aim offsets per four-pick build; neutral permanent upgrades; one white shot and one black countershot", baseline: results, comparisons }, null, 2));
} finally {
  console.info = savedInfo;
  await vite.close();
}
