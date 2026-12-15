import './headless-browser-env.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Mesh, Scene, Vector3 } from 'three';
import { createServer } from 'vite';

// Middleware mode only transforms local modules; no HTTP listener is started.
const vite = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)),
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } });
let config, physics, turn, layout;
try {
  [config, physics, turn, layout] = await Promise.all([
    vite.ssrLoadModule('/src/config.ts'), vite.ssrLoadModule('/src/physics.ts'),
    vite.ssrLoadModule('/src/turn.ts'), vite.ssrLoadModule('/src/layout.ts'),
  ]);
} catch (error) {
  await vite.close();
  throw error;
}
const meta = JSON.parse(readFileSync(new URL('../../public/assets/chess-set.meta.json', import.meta.url), 'utf8'));
const shot = { pieceId: 'white-pawn-d2', direction: new Vector3(0, 0, 1), normalizedPower: 0.82 };
const rates = [30, 60, 120, 144];
const targetSteps = 1200;

async function run(fps) {
  const world = await physics.createPhysicsRuntime(meta, layout.PIECE_INSTANCES, config.deriveBoardHalfExtent(meta.cellSize));
  try {
    physics.preSettlePhysics(world);
    const scene = { scene: new Scene(), controls: { enabled: true },
      pieceMeshes: new Map([...world.pieces.keys()].map(id => [id, new Mesh()])), breakableWallMeshes: new Map() };
    const turns = turn.createTurnRuntime(world, scene, {
      maxLaunchSpeed: config.MAX_LAUNCH_SPEED,
      strikeHeightRatio: config.STRIKE_HEIGHT_RATIO,
    });
    const source = world.pieces.get(shot.pieceId);
    assert.ok(source);
    const com = source.body.worldCom();
    assert.equal(turn.queueTurnLaunch(turns, {
      ...shot, applicationPoint: new Vector3(com.x, com.y, com.z),
    }).accepted, true);

    let accumulator = 0;
    let frames = 0;
    let settleStep = null;
    let settleState = null;
    let removals = [];
    turns.onPieceRemoved = id => removals.push(id);
    while (turns.physicsStepNumber < targetSteps) {
      if (++frames > fps * 30) throw new Error(`${fps} fps: did not reach ${targetSteps} steps`);
      // Match loop.ts's bounded frame delta, time scale, acceleration and step cap.
      const acceleration = turns.phase === 'settling' && turns.settleSeconds > 5
        ? Math.min(4.5, 1 + (turns.settleSeconds - 5) * 0.7) : 1;
      accumulator += Math.min(1 / fps, config.MAX_FRAME_DELTA) * config.TIME_SCALE * acceleration;
      let frameSteps = 0;
      while (accumulator >= config.FIXED_STEP && frameSteps < config.MAX_STEPS_PER_FRAME && turns.physicsStepNumber < targetSteps) {
        turn.applyPendingLaunchBeforeStep(turns);
        world.world.step();
        turn.updateTurnAfterStep(turns, config.FIXED_STEP);
        accumulator -= config.FIXED_STEP;
        frameSteps++;
        if (settleStep === null && turns.phase !== 'settling') {
          settleStep = turns.physicsStepNumber;
          settleState = { side: turns.currentSide, turn: turns.turnNumber, phase: turns.phase,
            forced: turns.forcedSettleCount };
        }
      }
      if (frameSteps === config.MAX_STEPS_PER_FRAME && accumulator >= config.FIXED_STEP) accumulator = 0;
    }
    assert.ok(settleStep !== null, `${fps} fps: shot never settled`);
    const pieces = [...world.pieces].map(([id, binding]) => {
      const p = binding.body.translation();
      const q = binding.body.rotation();
      return [id, ...[p.x, p.y, p.z, q.x, q.y, q.z, q.w].map(n => Number(n.toFixed(6)))];
    }).sort((a, b) => a[0].localeCompare(b[0]));
    return { fps, steps: turns.physicsStepNumber, settleStep, settleState, removals: removals.sort(),
      remaining: turn.countRemainingPieces(turns), pieces };
  } finally {
    world.world.free();
  }
}

const originalInfo = console.info;
console.info = () => {};
try {
  const baseline = await run(rates[0]);
  assert.equal(baseline.pieces.length, 30, 'reference shot should remove two pieces');
  assert.equal(baseline.removals.length, 2, 'both removals should pass through turn processing');
  assert.deepEqual(baseline.settleState, { side: 'black', turn: 1, phase: 'ready', forced: 0 });
  for (const fps of rates.slice(1)) {
    const actual = await run(fps);
    assert.deepEqual({ ...actual, fps: baseline.fps }, baseline, `${fps} fps diverged from 30 fps`);
  }
  console.info = originalInfo;
  console.log(`PASS production Rapier shot at ${rates.join('/')} fps: ${baseline.steps} steps, settled at ${baseline.settleStep}, ${baseline.pieces.length} pieces, ${baseline.removals.length} removals, turn ${baseline.settleState.turn}/${baseline.settleState.side}`);
} finally {
  console.info = originalInfo;
  await vite.close();
}
