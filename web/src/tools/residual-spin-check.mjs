import './headless-browser-env.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { Mesh, Scene } from 'three';

const vite = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)),
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } });
try {
  const [physics, turn, config, layout] = await Promise.all(['physics','turn','config','layout'].map(name => vite.ssrLoadModule('/src/'+name+'.ts')));
  const meta = JSON.parse(readFileSync(new URL('../../public/assets/chess-set.meta.json', import.meta.url), 'utf8'));
  const pair = ['white-bishop-c1', 'black-pawn-a7'].map(id => layout.PIECE_INSTANCES.find(p => p.id === id));
  async function replay(fast) {
    const world = await physics.createPhysicsRuntime(meta, pair, config.deriveBoardHalfExtent(meta.cellSize), { gameMode: 'stage', stageNumber: 1 });
    try {
      physics.preSettlePhysics(world);
      const body = world.pieces.get(pair[0].id).body;
      body.setTranslation({ ...body.translation(), x: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 30, z: 0 }, true);
      const scene = { scene: new Scene(), controls: { enabled: true }, pieceMeshes: new Map(pair.map(p => [p.id, new Mesh()])), breakableWallMeshes: new Map() };
      const t = turn.createTurnRuntime(world, scene, { maxLaunchSpeed: config.MAX_LAUNCH_SPEED, strikeHeightRatio: config.STRIKE_HEIGHT_RATIO });
      turn.setTurnGameMode(t, 'stage');
      t.phase = 'settling';
      t.pendingTurnChange = true;
      for (let frame = 1; frame <= 300; frame++) {
        const rate = fast ? turn.settlePlaybackRate(t) : 1;
        if (rate > 1) {
          assert.equal(turn.settlePlaybackRate({ ...t, gameMode: 'online' }), 1);
          assert.equal(turn.settlePlaybackRate({ ...t, pendingTurnChange: false }), 1);
        }
        const steps = Math.min(config.MAX_STEPS_PER_FRAME, Math.round(config.TIME_SCALE * rate / (60 * config.FIXED_STEP)));
        for (let step = 0; step < steps; step++) {
          world.world.step();
          turn.updateTurnAfterStep(t, config.FIXED_STEP);
          if (t.phase !== 'settling') return { frame, step: t.physicsStepNumber, side: t.currentSide,
            position: body.translation(), rotation: body.rotation() };
        }
      }
      assert.fail('spin never settled');
    } finally { world.world.free(); }
  }
  const before = await replay(false);
  const after = await replay(true);
  assert(after.frame < before.frame);
  assert.deepEqual({ ...after, frame: before.frame }, before);
  console.log('Spin at 60 fps:', before.frame, '→', after.frame, 'frames, identical pose at step', after.step);
} finally { await vite.close(); }
