import './headless-browser-env.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { BoxGeometry, Mesh, PerspectiveCamera, Scene, SphereGeometry, MeshBasicMaterial, Vector3 } from 'three';

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false } });
try {
  const aim = await vite.ssrLoadModule('/src/aim.ts');
  const motion = await vite.ssrLoadModule('/src/ui-motion.ts');
  const powerReadout = { style: {}, dataset: {}, textContent: '' };
  const rookCenterMax = aim.getAimMaxPower({ isRook: true, isBishop: false, hasCustomSpin: false });
  const rookSpinMax = aim.getAimMaxPower({ isRook: true, isBishop: false, hasCustomSpin: true });
  const queenSpinMax = aim.getAimMaxPower({ isRook: true, isBishop: true, hasCustomSpin: true });
  assert.equal(rookCenterMax, 1.5);
  assert.equal(rookSpinMax, 1);
  assert.equal(queenSpinMax, 1.5);
  const marks = new Map();
  const retryGauge = { dataset: { previousRatio: '1' }, style: { setProperty(key, value) { marks.set(key, value); } } };
  aim.updateRetryScale(retryGauge, .3, rookCenterMax);
  assert.ok(Math.abs(parseFloat(marks.get('--last-shot-position')) - 100 / 1.5) < 1e-8);
  assert.equal(marks.get('--current-shot-position'), '20%');
  retryGauge.dataset.previousRatio = '1.5';
  aim.updateRetryScale(retryGauge, .5, rookSpinMax);
  assert.equal(marks.get('--last-shot-ink'), 'transparent', 'a previous overdrive shot has no in-range tick when spin caps power at 100%');
  for (const [power, limit, expected] of [[.99, 1.5, '99%'], [1.01, 1.5, '101%'], [1.49, 1.5, '149%'], [1.5, 1.5, '150%'], [1, 1, '100%']]) {
    aim.applyPowerReadoutVisuals(powerReadout, power, aim.computeAimColor(power), false, limit);
    assert.ok(powerReadout.textContent.startsWith(expected), 'current numeric power remains visible');
    assert.equal(powerReadout.dataset.maxPower, `${Math.round(limit * 100)}%`);
    assert.equal(powerReadout.dataset.baseReached, String(power >= 1));
  }
  const line = () => ({ visible: false, geometry: { setPositions(points) { this.points = points; } } });
  const decoration = () => ({ visible: false, position: new Vector3() });
  const mesh = new Mesh(new SphereGeometry(0.5), new MeshBasicMaterial());
  const runtime = {
    sceneRuntime: { pieceMeshes: new Map([['rook', mesh]]) },
    activeAim: { pieceId: 'rook', direction: new Vector3(1, 0, 0), normalizedPower: 1.5, tracksPowerSounds: false },
    applicationPoint: new Vector3(), selectedPieceId: 'rook', marker: decoration(),
    bowstring: line(), faintBowstring: line(), bowPullMarker: decoration(), faintBowPullMarker: decoration(),
    groundRibbon: decoration(), faintGroundRibbon: decoration(), elevationRibbon: decoration(), faintElevationRibbon: decoration(),
    groundGuide: decoration(), knightLanding: decoration(), knightClearance: decoration(),
    powerReadout: { style: {}, hidden: false }, elevationGauge: { hidden: false },
    pendingLaunchFeedback: null, launchRestore: null, pulses: new Map(),
  };
  aim.prepareLaunchFeedback(runtime, 'rook');
  assert.ok(runtime.pendingLaunchFeedback);
  aim.cancelAim(runtime, true, true);
  assert.ok(runtime.pendingLaunchFeedback, 'accepted request survives release cleanup');
  assert.equal(runtime.bowstring.visible, false, 'request acceptance has no launch animation');
  aim.confirmLaunchFeedback(runtime, 'rook', 1000);
  assert.equal(runtime.bowstring.visible, true);
  const startX = runtime.bowstring.geometry.points[3];
  aim.updateLaunchPulses(runtime, 1040);
  assert.ok(Math.abs(runtime.bowstring.geometry.points[3]) < Math.abs(startX) / 4,
    'the string snaps back most of the distance by half time');
  aim.updateLaunchPulses(runtime, 1080);
  assert.equal(runtime.bowstring.visible, false);
  assert.equal(runtime.launchRestore, null);
  assert.deepEqual(mesh.scale.toArray(), [1, 1, 1], 'renderer mesh silhouette stays unchanged');

  runtime.activeAim = { pieceId: 'rook', direction: new Vector3(1, 0, 0), normalizedPower: 1, tracksPowerSounds: false };
  runtime.applicationPoint = new Vector3();
  aim.prepareLaunchFeedback(runtime, 'rook');
  aim.cancelAim(runtime, true);
  aim.confirmLaunchFeedback(runtime, 'rook', 2000);
  assert.equal(runtime.bowstring.visible, false, 'denied or cancelled request stays silent');

  runtime.activeAim = { pieceId: 'rook', direction: new Vector3(1, 0, 0), normalizedPower: 1, tracksPowerSounds: false };
  runtime.applicationPoint = new Vector3();
  aim.prepareLaunchFeedback(runtime, 'rook');
  aim.cancelAim(runtime, true, true);
  aim.confirmLaunchFeedback(runtime, 'other', 3000);
  assert.equal(runtime.bowstring.visible, false, 'wrong piece cannot consume snapshot');

  runtime.activeAim = { pieceId: 'rook', direction: new Vector3(1, 0, 0), normalizedPower: 1, tracksPowerSounds: false };
  runtime.applicationPoint = new Vector3();
  aim.prepareLaunchFeedback(runtime, 'rook');
  aim.cancelAim(runtime, true, true);
  motion.setMotionReduced(true);
  assert.equal(runtime.pendingLaunchFeedback, null, 'motion preference clears pending snapshot');
  aim.confirmLaunchFeedback(runtime, 'rook', 4000);
  assert.equal(runtime.bowstring.visible, false);
  motion.setMotionReduced(false);
  // Match the rendered Knight preview against clear ground, an intervening piece and a blocked landing.
  const knight = new Mesh(new BoxGeometry(.2, .4, .2));
  knight.position.y = .2;
  const scene = { scene: new Scene(), camera: new PerspectiveCamera(), renderer: { domElement: {} },
    pieceMeshes: new Map([['knight', knight]]), pinballObstacleMeshes: new Map(), breakableWallMeshes: new Map(),
    boardHalfExtent: 4, boardTop: 0, boardHoleRectangles: [] };
  scene.camera.position.set(3, 4, 4);
  const createElement = document.createElement;
  document.createElement = () => ({ hidden: true, style: {}, setAttribute() {}, querySelector() { return {}; } });
  const jump = aim.createAimRuntime(scene);
  document.createElement = createElement;
  jump.selectedPieceId = 'knight';
  jump.applicationPoint = knight.position.clone();
  jump.activeAim = { pieceId: 'knight', isKnight: true, direction: new Vector3(0, 0, 1), normalizedPower: 0 };
  const pieces = new Map([['knight', { instance: { type: 'Knight' },
    body: { translation: () => knight.position, rotation: () => knight.quaternion } }]]);
  const draw = () => aim.updateAimVisuals(jump, pieces, 0, { gameMode: 'stage', maxLaunchSpeed: 11 });
  draw();
  assert.ok(!jump.knightLanding.visible && !jump.elevationRibbon.visible);
  jump.activeAim.normalizedPower = .12;
  draw();
  const z = jump.knightLanding.position.z;
  assert.ok(jump.knightLanding.visible && z > 0 && !jump.groundGuide.visible);
  assert.equal(jump.elevationRibbon.geometry.drawRange.count * 2, jump.elevationRibbon.geometry.index.count);
  const pawn = new Mesh(new BoxGeometry(.2, .2, .2));
  pawn.position.set(0, .1, z / 2);
  pawn.updateMatrixWorld();
  scene.pieceMeshes.set('pawn', pawn);
  draw();
  assert.ok(jump.knightClearance.visible && jump.knightLanding.visible);
  pawn.position.z = z;
  pawn.updateMatrixWorld();
  draw();
  assert.ok(!jump.knightClearance.visible && !jump.knightLanding.visible);
  scene.pieceMeshes.delete('pawn');
  scene.boardHoleRectangles.push({ minX: -.2, maxX: .2, minZ: z - .2, maxZ: z + .2 });
  draw();
  assert.equal(jump.knightLanding.visible, false);
  scene.boardHoleRectangles.length = 0;
  scene.boardHalfExtent = z / 2;
  draw();
  assert.equal(jump.knightLanding.visible, false);
  scene.boardHalfExtent = 4;
  draw();
  aim.cancelAim(jump, true);
  assert.ok(!jump.knightClearance.visible && !jump.knightLanding.visible && !jump.elevationRibbon.visible);
  console.log('PASS power limits/boundaries; accepted/actual launch boundary, 80ms restore, cancellation, mismatch, reduced motion, unchanged mesh');
} finally {
  await vite.close();
}
