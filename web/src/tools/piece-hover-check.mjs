import './headless-browser-env.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { BackSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, SphereGeometry } from 'three';

document.createElement = () => ({ className: '', hidden: true, style: {}, offsetWidth: 76, offsetHeight: 26 });
const parent = { append() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }) };
const vite = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)), configFile: false,
  logLevel: 'error', server: { middlewareMode: true, hmr: false } });
try {
  const { createPieceHover } = await vite.ssrLoadModule('/src/piece-hover.ts');
  const cue = createPieceHover(parent);
  const piece = new Mesh(new SphereGeometry(1), new MeshBasicMaterial());
  piece.name = 'black-king';
  new Scene().add(piece);
  const camera = new PerspectiveCamera(45, 1, .1, 100);
  camera.position.set(0, 0, 5); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
  piece.updateMatrixWorld(true);
  cue.show(piece, 'King');
  assert.equal(piece.children.length, 2, 'two silhouette edges attach to the actual piece');
  assert.equal(cue.label.hidden, false);
  assert.ok(cue.label.textContent, 'localized piece name is present');
  assert.ok(piece.children.every(edge => edge.material.side === BackSide), 'edges face away from the picker');
  cue.update(camera, { getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }) });
  assert.ok(cue.label.style.left && cue.label.style.top, 'name tracks projected piece');
  cue.hide();
  assert.equal(piece.children.length, 0);
  assert.equal(cue.label.hidden, true);
  console.log('PASS piece hover: localized label, two edges, projection and cleanup');
} finally { await vite.close(); }
