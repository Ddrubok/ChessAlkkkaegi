import './headless-browser-env.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { Mesh, Scene, Vector3 } from 'three';

const root = fileURLToPath(new URL('../..', import.meta.url));
const meta = JSON.parse(await readFile(new URL('../../public/assets/chess-set.meta.json', import.meta.url), 'utf8'));
const vite = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, define: { __CRAZYGAMES_BUILD__: 'true', __POKI_BUILD__: 'false' } });
const round = n => Number(n.toFixed(3));

try {
  const physics = await vite.ssrLoadModule('/src/physics.ts');
  const turn = await vite.ssrLoadModule('/src/turn.ts');
  const stage = await vite.ssrLoadModule('/src/stage.ts');
  const config = await vite.ssrLoadModule('/src/config.ts');
  const { PIECE_INSTANCES } = await vite.ssrLoadModule('/src/layout.ts');
  const giantPawn = { sizeGrade: 0, weightGrade: 0, forceGrade: 0, giantPawn: true, proneStart: false, picksSoFar: 1 };
  const trials = [
    { stageNumber: 2, source: 'white-pawn-d3', target: 'black-pawn-d5', powers: [.1,.2,.3,.4,.5,.6,1] },
    { stageNumber: 2, source: 'white-rook-e1', target: 'black-rook-e8', powers: [.2,.3,.4,.5,.6,.7,1] },
    { stageNumber: 3, source: 'white-knight-e1', target: 'black-pawn-e5', blocker: 'white-pawn-e3', powers: [.1,.15,.2,.25,.3,.35,.4,.5,.6,1] },
    { stageNumber: 3, source: 'white-pawn-b3', target: 'black-pawn-b6', powers: [.2,.3,.4,.5,.6,.7,1] },
    { stageNumber: 4, source: 'white-rook-a1', target: 'black-pawn-a6', powers: [.1,.15,.2,.25,.3,.35,.4,.5,.6,1] },
    { stageNumber: 4, source: 'white-knight-f1', target: 'black-pawn-f5', blocker: 'white-pawn-f3', powers: [.1,.15,.2,.25,.3,.35,.4,.5,.6,1] },
    { key: 'stage4-giant-knight', stageNumber: 4, source: 'white-knight-f1', target: 'black-pawn-f5', blocker: 'white-pawn-f3', runCards: giantPawn, powers: [.1,.15,.2,.25,.3] },
  ];
  const results = new Map();
  for (const trial of trials) {
    const rows = [];
    for (const power of trial.powers) {
      const options = { gameMode: 'stage', stageNumber: trial.stageNumber, ...(trial.runCards ? { runCards: trial.runCards } : {}) };
      const oldInfo = console.info; console.info = () => {};
      let runtime;
      try {
        runtime = await physics.createPhysicsRuntime(meta, PIECE_INSTANCES, stage.computeStageBoardHalfExtent(meta.cellSize, 'stage', trial.stageNumber), options);
        physics.preSettlePhysics(runtime);
        if (trial.stageNumber >= 3) assert.ok(runtime.breakableWalls.size > 0, `Stage ${trial.stageNumber} perimeter walls must be live`);
        const source = runtime.pieces.get(trial.source), target = runtime.pieces.get(trial.target);
        assert.ok(source && target, `${trial.source} -> ${trial.target} missing`);
        const startSource = source.body.translation(), startTarget = target.body.translation();
        const blocker = trial.blocker && runtime.pieces.get(trial.blocker);
        const startBlocker = blocker?.body.translation();
        const scene = { scene: new Scene(), controls: { enabled: true }, pieceMeshes: new Map([[trial.source, new Mesh()]]), breakableWallMeshes: new Map() };
        const turns = turn.createTurnRuntime(runtime, scene, { maxLaunchSpeed: config.MAX_LAUNCH_SPEED, strikeHeightRatio: 0 });
        turn.setTurnGameMode(turns, 'stage');
        const direction = new Vector3(startTarget.x - startSource.x, 0, startTarget.z - startSource.z).normalize();
        const com = source.body.worldCom();
        turns.pendingLaunch = { pieceId: trial.source, direction, normalizedPower: power, applicationPoint: new Vector3(com.x, com.y, com.z), speedMultiplier: 1 };
        assert.ok(turn.applyPendingLaunchBeforeStep(turns));
        let touchedTarget = false, touchedBlocker = false, targetMaxTravel = 0, blockerMaxTravel = 0, knightOverBlocker = false;
        let firstTargetStep = null, firstBlockerStep = null, firstJumpStep = null, wallContacts = 0;
        for (let step = 1; step <= 480; step++) {
          runtime.world.step();
          runtime.world.contactPair(source.collider, target.collider, manifold => { if (manifold.numSolverContacts() > 0) { touchedTarget = true; firstTargetStep ??= step; } });
          if (blocker) runtime.world.contactPair(source.collider, blocker.collider, manifold => { if (manifold.numSolverContacts() > 0) { touchedBlocker = true; firstBlockerStep ??= step; } });
          const sourceAt = source.body.translation(), targetAt = target.body.translation();
          targetMaxTravel = Math.max(targetMaxTravel, Math.hypot(targetAt.x - startTarget.x, targetAt.z - startTarget.z));
          if (blocker) {
            const blockerAt = blocker.body.translation();
            blockerMaxTravel = Math.max(blockerMaxTravel, Math.hypot(blockerAt.x - startBlocker.x, blockerAt.z - startBlocker.z));
            if (sourceAt.z > startBlocker.z + meta.cellSize * .4 && sourceAt.y > blockerAt.y + .15) { knightOverBlocker = true; firstJumpStep ??= step; }
          }
          wallContacts += physics.scanBreakableWallContacts(runtime).length;
          physics.applyPendingBreakableWallDestructions(runtime);
        }
        const sourceEnd = source.body.translation(), targetEnd = target.body.translation();
        rows.push({ power, hit: touchedTarget, hitStep: firstTargetStep, targetTravel: round(targetMaxTravel), blockerHit: touchedBlocker, blockerHitStep: firstBlockerStep, blockerTravel: round(blockerMaxTravel), jumped: knightOverBlocker, jumpStep: firstJumpStep, sourceSafe: sourceEnd.y > -.5 && Math.abs(sourceEnd.x) < runtime.boardHalfExtent + .2 && Math.abs(sourceEnd.z) < runtime.boardHalfExtent + .2, sourceEnd: { x: round(sourceEnd.x), z: round(sourceEnd.z), y: round(sourceEnd.y) }, targetEnd: { x: round(targetEnd.x), z: round(targetEnd.z), y: round(targetEnd.y) }, wallContacts });
      } finally { console.info = oldInfo; runtime?.world.free(); }
    }
    results.set(trial.key ?? trial.source, rows);
  }
  const effective = (source, powers, { jump = false } = {}) => {
    const rows = results.get(source).filter(row => powers.includes(row.power));
    assert.equal(rows.length, powers.length);
    for (const row of rows) {
      assert.ok(row.hit && row.targetTravel >= .5 && row.sourceSafe, `${source} at ${row.power}: ineffective ${JSON.stringify(row)}`);
      if (jump) assert.ok(row.jumped && row.jumpStep < row.hitStep && !row.blockerHit && row.blockerTravel === 0, `${source} at ${row.power}: blocked ${JSON.stringify(row)}`);
    }
    return rows.map(({ power, hitStep, targetTravel, sourceSafe, jumped, jumpStep, blockerTravel, wallContacts }) => ({ power, hitStep, targetTravel, sourceSafe, ...(jump ? { jumped, jumpStep, blockerTravel, wallContacts } : {}) }));
  };
  const summary = {
    stage2PawnShort: effective('white-pawn-d3', [.2,.3]),
    stage2RookLong: effective('white-rook-e1', [.2,.3]),
    stage3KnightJump: effective('white-knight-e1', [.1,.15], { jump: true }),
    stage3PawnOpen: effective('white-pawn-b3', [.2,.3]),
    stage4RookOpen: effective('white-rook-a1', [.2,.3]),
    stage4KnightJump: effective('white-knight-f1', [.1,.15], { jump: true }),
    stage4GiantKnightJump: effective('stage4-giant-knight', [.1,.15], { jump: true }),
  };
  assert.equal(results.get('white-knight-e1').find(row => row.power === 1).hit, false, 'Full power should not dominate the Knight choice');
  assert.ok(summary.stage3KnightJump.some(row => row.wallContacts > 0), 'Stage 3 wall contact path must be exercised');
  console.log(`CrazyGames stage choice physics: PASS ${JSON.stringify(summary)}`);
} finally { await vite.close(); }
