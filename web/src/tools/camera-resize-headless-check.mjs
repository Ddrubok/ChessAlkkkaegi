import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { PerspectiveCamera, Spherical, Vector3 } from 'three';
import { createServer } from 'vite';

const vite = await createServer({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true },
});

try {
  const { handleCameraFitChanged } = await vite.ssrLoadModule('/src/input.ts');
  const camera = new PerspectiveCamera(45, 844 / 390);
  const target = new Vector3();
  const angle = new Spherical(8, 1.1, 2.2);
  camera.position.setFromSpherical(angle);
  camera.lookAt(target);
  const controls = { target, minDistance: 0, maxDistance: 0, update() {} };
  const runtime = {
    mode: 'classic', state: 'selected-preview', gesture: null,
    aimRuntime: { selectedPieceId: 'white-pawn' }, cameraTransition: null,
    sceneRuntime: { camera, controls, minimumCameraDistance: 14, boardHalfExtent: 5 },
  };

  camera.aspect = 390 / 844;
  camera.updateProjectionMatrix();
  handleCameraFitChanged(runtime);
  const fitted = new Spherical().setFromVector3(camera.position.clone().sub(target));
  assert.equal(fitted.radius, 14, 'selected classic view must refit in portrait');
  assert(Math.abs(fitted.phi - angle.phi) < 1e-10);
  assert(Math.abs(fitted.theta - angle.theta) < 1e-10);
  assert.equal(runtime.aimRuntime.selectedPieceId, 'white-pawn');
  assert.equal(runtime.state, 'selected-preview');

  runtime.cameraTransition = {
    toSpherical: new Spherical(8, angle.phi, angle.theta),
    minDistance: 0, maxDistance: 0,
  };
  handleCameraFitChanged(runtime);
  assert.equal(runtime.cameraTransition.toSpherical.radius, 14, 'in-flight camera restore must refit');
  assert.equal(runtime.cameraTransition.toSpherical.phi, angle.phi);
  assert.equal(runtime.cameraTransition.toSpherical.theta, angle.theta);
  runtime.cameraTransition = null;

  runtime.sceneRuntime.minimumCameraDistance = 7;
  handleCameraFitChanged(runtime);
  assert.equal(camera.position.distanceTo(target), 14, 'landscape must preserve existing zoom');
  assert.equal(controls.minDistance, 7);
  camera.position.setFromSpherical(angle);
  runtime.sceneRuntime.minimumCameraDistance = 14;
  handleCameraFitChanged(runtime, true);
  assert.equal(camera.position.distanceTo(target), 14);
  runtime.sceneRuntime.minimumCameraDistance = 7;
  handleCameraFitChanged(runtime, true);
  assert(Math.abs(camera.position.distanceTo(target) - 8) < 1e-8, 'restore the pre-rotation distance');
  runtime.sceneRuntime.minimumCameraDistance = 14;
  handleCameraFitChanged(runtime, true);
  camera.position.setLength(16);
  runtime.sceneRuntime.minimumCameraDistance = 7;
  handleCameraFitChanged(runtime, true);
  assert(Math.abs(camera.position.distanceTo(target) - 16) < 1e-8, 'manual zoom takes priority');
  console.log('PASS selected resize fit, angles, selection, and landscape zoom');
} finally {
  await vite.close();
}
