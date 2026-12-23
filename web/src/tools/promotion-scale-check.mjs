import './headless-browser-env.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { Mesh } from 'three';

const root = fileURLToPath(new URL('../..', import.meta.url));
const meta = JSON.parse(await readFile(new URL('../../public/assets/chess-set.meta.json', import.meta.url), 'utf8'));
const vite = await createServer({ root, configFile: false, logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false } });
let runtime;
try {
  const { createPhysicsRuntime, promotePieceBody } = await vite.ssrLoadModule('/src/physics.ts');
  const { promotePieceMesh } = await vite.ssrLoadModule('/src/scene.ts');
  const { PIECE_INSTANCES } = await vite.ssrLoadModule('/src/layout.ts');
  const { deriveBoardHalfExtent } = await vite.ssrLoadModule('/src/config.ts');
  const options = { gameMode: 'stage', stageNumber: 5, runCards: {
    sizeGrade: 1, weightGrade: 1, forceGrade: 0, giantPawn: false, proneStart: false, picksSoFar: 0,
  } };
  runtime = await createPhysicsRuntime(meta, PIECE_INSTANCES, deriveBoardHalfExtent(meta.cellSize), options);
  const pieces = [...runtime.pieces.values()];
  const queen = pieces.find(({ instance }) => instance.side === 'white' && instance.type === 'Queen');
  const blackQueen = pieces.find(({ instance }) => instance.side === 'black' && instance.type === 'Queen');
  for (const side of ['black', 'white']) {
    const pawn = pieces.find(({ instance }) => instance.side === side && instance.type === 'Pawn');
    assert.ok(pawn);
    pawn.body.setLinvel({ x: 0.3, y: 0.2, z: -0.1 }, true);
    pawn.body.setAngvel({ x: -0.2, y: 0.1, z: 0.4 }, true);
    const before = { position: { ...pawn.body.translation() }, velocity: { ...pawn.body.linvel() }, spin: { ...pawn.body.angvel() } };
    const promoted = promotePieceBody(runtime, pawn.instance.id, 'Queen', meta);
    const mesh = new Mesh();
    promotePieceMesh({ pieceMeshes: new Map([[pawn.instance.id, mesh]]) },
      { geometries: new Map([['Queen', mesh.geometry]]) },
      pawn.instance.id, 'Queen', promoted.uniformScale);
    assert.equal(mesh.scale.x, promoted.uniformScale);
    assert.deepEqual({ ...promoted.body.translation() }, before.position);
    assert.deepEqual({ ...promoted.body.linvel() }, before.velocity);
    assert.deepEqual({ ...promoted.body.angvel() }, before.spin);
    if (side === 'black') {
      assert.equal(promoted.uniformScale, blackQueen.uniformScale);
      assert.ok(Math.abs(promoted.originalHullMass / blackQueen.originalHullMass - 1) < 1e-5);
      assert.ok(Math.abs(promoted.upgradeAdditionalMass / promoted.originalHullMass - 0.2) < 1e-10);
    } else {
      assert.equal(promoted.uniformScale, queen.uniformScale);
      assert.equal(promoted.uniformScale, 1.02);
      assert.ok(Math.abs(promoted.upgradeAdditionalMass / promoted.originalHullMass - 0.05) < 1e-10);
      assert.ok(Math.abs(promoted.originalHullMass / queen.originalHullMass - 1) < 1e-5);
    }
  }
  console.log('PASS: promoted stage 5 Queens use Queen size and weight, share mesh scale, and retain motion');
} finally {
  runtime?.world.free();
  await vite.close();
}
