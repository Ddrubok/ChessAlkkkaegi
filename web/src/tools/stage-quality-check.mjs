import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { DirectionalLight, Group, Mesh, Scene } from "three";
import { createServer } from "vite";

const vite = await createServer({ root: fileURLToPath(new URL("../..", import.meta.url)),
  configFile: false, logLevel: "error", server: { middlewareMode: true, hmr: false } });
try {
  const { cacheBoardShadows } = await vite.ssrLoadModule("/src/scene.ts");
  const scene = new Scene(), sun = new DirectionalLight(), group = new Group(), piece = new Mesh();
  cacheBoardShadows(scene, sun);
  scene.add(group); group.add(piece); piece.castShadow = true;
  const redraw = () => {
    scene.updateMatrixWorld();
    scene.onBeforeRender();
    const redraw = sun.shadow.needsUpdate;
    sun.shadow.map ??= {};
    sun.shadow.needsUpdate = false;
    return redraw;
  };
  assert.equal(sun.shadow.autoUpdate, false);
  assert(redraw()); assert(!redraw());
  piece.position.x++; assert(redraw()); assert(!redraw());
  group.rotation.y = .4; assert(redraw());
  piece.visible = false; assert(redraw()); assert(!redraw());
  piece.visible = true; assert(redraw());
  group.remove(piece); group.add(piece.clone()); assert(redraw());
  group.clear(); assert(redraw()); assert(!redraw());

  const model = await vite.ssrLoadModule("/src/solo-run.ts");
  const cache = new Map();
  const storage = { getItem: k => cache.get(k) ?? null, setItem: (k,v) => cache.set(k,v), removeItem: k => cache.delete(k) };
  const reload = () => model.readSoloRun(null, storage).run;
  const initial = model.createSoloRun(null, 1);
  assert(model.saveSoloRun(initial, storage));
  assert(cache.has("ca_web_solo_run_v3:guest"));
  const offer = model.recordSoloRunResult(reload(), "white");
  assert(model.saveSoloRun(offer, storage)); assert.deepEqual(reload(), offer);
  assert.equal(model.readSoloRun("other", storage).run, null);
  const pick = model.chooseSoloRunCard(reload(), "weight");
  assert(model.saveSoloRun(pick, storage));
  const ready = model.readySoloRun(reload());
  assert(model.saveSoloRun(ready, storage));
  assert.equal(reload().cards.weightGrade, 1);
  assert.equal(reload().stage, 2);
  assert(!model.clearWebCheckpoint(offer, storage));
  assert(!model.clearWebCheckpoint(ready, { ...storage, removeItem() { throw Error("blocked"); } }));
  assert.deepEqual(reload(), ready);
  assert(model.clearWebCheckpoint(ready, storage));
  assert.equal(reload(), null);
  const playtest = await vite.ssrLoadModule("/src/stage-playtest.ts");
  globalThis.window = new EventTarget();
  globalThis.sessionStorage = storage;
  const events = playtest.createStagePlaytest();
  events.start(1); events.out(); events.finish("loss"); events.finish("win");
  events.start(1); events.retry(); events.shot(); events.out(); events.finish("win");
  events.offer(1, ["weight"]); events.start(2); events.pick(1,"weight");
  window.dispatchEvent(new Event("pagehide"));
  const rows = JSON.parse(storage.getItem("ca_playtest_v1"));
  assert.deepEqual(rows[0], { stage:1, outcome:"loss" });
  assert.equal(rows[1].retryOf, "loss");
  assert(rows[1].outMs >= rows[1].shotMs);
  assert.equal(rows[1].picked, "weight");
  assert.deepEqual(rows[2], { stage:2, outcome:"interrupted" });
  console.log("PASS shadow invalidation, campaign recovery, interrupted writes and manual playtest events");
} finally { await vite.close(); }
