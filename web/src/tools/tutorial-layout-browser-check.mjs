// Requires Playwright (or PLAYWRIGHT_MODULE pointing to an existing installation).
// Run from web: node src/tools/tutorial-layout-browser-check.mjs [--webkit]
// Every advanced tutorial step keeps a playable board beside its coach card and the shot dock.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const pw = process.env.PLAYWRIGHT_MODULE;
const { chromium, webkit } = await import(pw ? (pw.startsWith('file:') ? pw : pathToFileURL(resolve(pw)).href) : 'playwright');
const useWebkit = process.argv.includes('--webkit');
const webRoot = fileURLToPath(new URL('../..', import.meta.url));
const port = Number(process.env.TUTORIAL_LAYOUT_QA_PORT || 5213);
const server = await createServer({ root: webRoot, mode: 'staging', logLevel: 'error',
  ...(process.env.QA_VITE_CACHE ? { cacheDir: process.env.QA_VITE_CACHE } : {}),
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
  plugins: [{ name: 'tutorial-layout-observation', enforce: 'pre', transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/main.ts')) return;
    // Read-only access to the step launcher and the rendered piece positions in this test server.
    const marker = 'setMainMenuReady(menuRuntime, true);';
    assert.ok(code.includes(marker), 'Main menu observation marker changed');
    return code.replace(marker, `window.__tutorialLayoutQA = {
  start: async (step) => { await startModeAction("tutorial", step, "advanced"); hideMainMenuAfterModeStart(menuRuntime); },
  ready: () => turnRuntime.phase === "ready" && !inputRuntime.cameraTransition,
  project: (side, type) => {
    const rect = sceneRuntime.renderer.domElement.getBoundingClientRect();
    const toScreen = (q) => ({ x: rect.left + (q.x + 1) * rect.width / 2, y: rect.top + (1 - q.y) * rect.height / 2 });
    const board = sceneRuntime.boardMeshes.flatMap((mesh) => {
      mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox;
      return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => toScreen(min.clone().set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(mesh.matrixWorld).project(sceneRuntime.camera)));
    });
    const pieces = [...physicsRuntime.pieces].filter(([pieceId, body]) => body.instance.side === side && (!type || body.instance.type === type))
      .map(([pieceId]) => sceneRuntime.pieceMeshes.get(pieceId)).filter((mesh) => mesh && mesh.visible)
      .map((mesh) => toScreen(mesh.getWorldPosition(mesh.position.clone()).project(sceneRuntime.camera)));
    return { board: { top: Math.min(...board.map((p) => p.y)), bottom: Math.max(...board.map((p) => p.y)), left: Math.min(...board.map((p) => p.x)), right: Math.max(...board.map((p) => p.x)) }, pieces };
  },
};
${marker}`);
  } }],
});
await server.listen();
const browser = await (useWebkit ? webkit : chromium).launch({ headless: true, ...(useWebkit ? {} : { channel: process.env.QA_BROWSER_CHANNEL ?? 'msedge' }) });
const STEP_PIECE = { 1: 'Pawn', 2: 'Knight', 3: 'Bishop', 4: 'King', 5: null };
const failures = [];
try {
  for (const [width, height, lang = 'ru'] of [[844, 390], [844, 320], [640, 320], [568, 320], [667, 375], [320, 568], [320, 581], [390, 844], [412, 915, 'de'], [1280, 720]]) {
    const id = `${useWebkit ? 'webkit' : 'chromium'} ${width}x${height} ${lang}`;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    await context.addInitScript(lang => {
      localStorage.setItem('app_language', lang);
      localStorage.setItem('ca_logged_in_user', 'true');
      localStorage.setItem('ca_local_nickname', 'Player');
    }, lang);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    try {
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.waitForFunction(() => window.__tutorialLayoutQA, null, { timeout: 90000 });
      for (const step of [1, 2, 3, 4, 5]) {
        await page.evaluate(step => window.__tutorialLayoutQA.start(step), step);
        await page.waitForFunction(() => window.__tutorialLayoutQA.ready());
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const layout = await page.evaluate(type => {
          const box = e => { if (!e || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
          const crosses = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
          const inside = r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
          const coach = box(document.querySelector('.tutorial-coach-card'));
          const skip = box(document.querySelector('.tutorial-skip-button'));
          const canvas = document.querySelector('#app > .game-canvas').getBoundingClientRect();
          const { board, pieces } = window.__tutorialLayoutQA.project('white', type);
          const ui = ['.tutorial-coach-card', '.aim-parameters', '.strike-action-bar', '.classic-cancel-control', '.king-swap-banner', '.aim-elevation', '.input-mode-toggle', '.return-menu-button']
            .map(s => [s, box(document.querySelector(s))]).filter(([, r]) => r);
          const dock = ui.filter(([s]) => s !== '.tutorial-coach-card' && s !== '.input-mode-toggle' && s !== '.return-menu-button');
          return {
            canvasHeight: canvas.height, boardHeight: board.bottom - board.top,
            coachInside: !!coach && inside(coach), skipInside: !!skip && inside(skip),
            coachOverDock: coach ? dock.filter(([, r]) => crosses(coach, r)).map(([s]) => s) : [],
            coachOverBoard: !!coach && crosses(coach, board),
            reachable: pieces.filter(p => document.elementFromPoint(p.x, p.y) === document.querySelector('#app > .game-canvas')).length,
          };
        }, STEP_PIECE[step]);
        const where = `step ${step}/5`;
        assert.ok(layout.coachInside && layout.skipInside, `${where}: coach card or skip button leaves the viewport`);
        assert.deepEqual(layout.coachOverDock, [], `${where}: coach card overlaps ${layout.coachOverDock.join(', ')}`);
        assert.ok(!layout.coachOverBoard, `${where}: coach card covers the board`);
        assert.ok(layout.canvasHeight >= Math.min(width, height) * 0.22, `${where}: board canvas is ${Math.round(layout.canvasHeight)}px of ${width}x${height}`);
        assert.ok(layout.boardHeight >= 40, `${where}: board is ${Math.round(layout.boardHeight)}px tall`);
        assert.ok(layout.reachable > 0, `${where}: no ${STEP_PIECE[step] ?? 'white piece'} can be tapped on the board`);
      }
      console.log(`PASS ${id}`);
    } catch (error) {
      failures.push(`${id}: ${error.message.split('\n')[0]}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
assert.deepEqual(failures, [], `Advanced tutorial layout checks failed:\n${failures.join('\n')}`);
console.log('PASS advanced tutorial layout browser checks');
