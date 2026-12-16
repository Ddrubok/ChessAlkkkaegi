// Requires Playwright (or PLAYWRIGHT_MODULE pointing to an existing installation).
// Run from web: node src/tools/strike-panel-layout-browser-check.mjs [--webkit]
// Landscape strike-point editing must not be painted over by the left player seat or the piece identity.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const pw = process.env.PLAYWRIGHT_MODULE;
const { chromium, webkit, devices } = await import(pw ? (pw.startsWith('file:') ? pw : pathToFileURL(resolve(pw)).href) : 'playwright');
const useWebkit = process.argv.includes('--webkit');
const webRoot = fileURLToPath(new URL('../..', import.meta.url));
const port = Number(process.env.STRIKE_LAYOUT_QA_PORT || 5211);
const server = await createServer({ root: webRoot, mode: 'staging', logLevel: 'error',
  ...(process.env.QA_VITE_CACHE ? { cacheDir: process.env.QA_VITE_CACHE } : {}),
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
  plugins: [{ name: 'strike-layout-observation', enforce: 'pre', transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/input.ts')) return;
    // Expose read-only piece hit points in this test server; input and physics stay unchanged.
    const marker = '  policy.onModeChanged(initialMode);';
    assert.ok(code.includes(marker), 'Input runtime observation marker changed');
    return code.replace(marker, `${marker}
window.__strikeLayoutQA = () => [...sceneRuntime.pieceMeshes].filter(([id, m]) => m.visible && id.startsWith('white-pawn')).map(([id, m]) => {
  const v = sceneRuntime.renderer.domElement.getBoundingClientRect();
  const q = m.getWorldPosition(m.position.clone()).project(sceneRuntime.camera);
  const x = v.left + (q.x + 1) * v.width / 2, y = v.top + (1 - q.y) * v.height / 2;
  for (const dy of [0, -6, -12, 6]) if (raycastNearestPiece(runtime, { clientX: x, clientY: y + dy }) === id) return { id, x, y: y + dy };
  return null;
}).filter(Boolean);`);
  } }],
});
await server.listen();
const browser = await (useWebkit ? webkit : chromium).launch({ headless: true, ...(useWebkit ? {} : { channel: process.env.QA_BROWSER_CHANNEL ?? 'msedge' }) });
const failures = [];
try {
  for (const [width, height, lang = 'en'] of [[740, 360], [667, 375], [600, 450, 'de'], [844, 390], [720, 545, 'de'], [1024, 768], [1280, 720], [390, 844]]) {
    const id = `${useWebkit ? 'webkit' : 'chromium'} ${width}x${height} ${lang}`;
    const descriptor = width >= 1000 ? devices['iPad Pro 11 landscape'] : devices[width > height ? 'iPhone 13 landscape' : 'iPhone 13'];
    const context = await browser.newContext({ ...descriptor, viewport: { width, height }, screen: { width, height }, serviceWorkers: 'block' });
    await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    await context.addInitScript(lang => localStorage.setItem('app_language', lang), lang);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const tap = selector => page.locator(selector).filter({ visible: true }).first().tap();
    try {
      await page.goto(`http://127.0.0.1:${port}/?playtest=1`);
      await page.locator('.tutorial-skip-button').waitFor({ timeout: 90000 });
      await tap('.tutorial-skip-button');
      await page.waitForTimeout(900);
      await tap('[data-mode="billiards"]');
      await page.waitForTimeout(300);
      const pawns = await page.evaluate(() => window.__strikeLayoutQA());
      const pawn = pawns.sort((a, b) => Math.abs(a.x - width / 2) - Math.abs(b.x - width / 2))[0];
      assert.ok(pawn, 'No tappable white pawn');
      await page.touchscreen.tap(pawn.x, pawn.y);
      await page.waitForTimeout(700);
      await tap('[data-action="strike"]');
      await page.waitForTimeout(450);
      const canvas = await page.locator('.strike-point-panel-canvas').boundingBox();
      await page.touchscreen.tap(canvas.x + canvas.width / 2, canvas.y + canvas.height * .25);
      await page.waitForTimeout(250);
      // Seats ignore pointer events, so elementFromPoint cannot see them; compare painted rectangles instead.
      const layout = await page.evaluate(() => {
        const shown = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        const panel = document.querySelector('.strike-point-panel');
        const p = panel.getBoundingClientRect();
        const marker = document.querySelector('.strike-point-panel-marker');
        const covering = [...document.querySelectorAll('.match-seat, .piece-identity, .aim-parameters, .match-dock, .turn-hud-container, .king-swap-banner')]
          .filter(shown).filter(e => { const r = e.getBoundingClientRect(); return r.left < p.right - 1 && r.right > p.left + 1 && r.top < p.bottom - 1 && r.bottom > p.top + 1; })
          .map(e => e.className.split(' ')[0] + (e.dataset.owner ? `[${e.dataset.owner}]` : ''));
        return { open: !panel.hidden, inside: p.left >= 0 && p.top >= 0 && p.right <= innerWidth && p.bottom <= innerHeight,
          covering, marker: !marker.hidden && marker.getBoundingClientRect().width > 0 };
      });
      assert.ok(layout.open, 'Strike panel did not open');
      assert.ok(layout.inside, 'Strike panel leaves the viewport');
      assert.deepEqual(layout.covering, [], `Strike panel is painted over by ${layout.covering.join(', ')}`);
      assert.ok(layout.marker, 'Chosen strike point is not shown');
      // Expanded piece details must stay clear of the strike panel and the action dock.
      if (width > height && await page.locator('.piece-identity summary').isVisible()) {
        await tap('.piece-identity summary');
        await page.waitForTimeout(250);
        const details = await page.evaluate(() => {
          const identity = document.querySelector('.piece-identity');
          const d = identity.getBoundingClientRect();
          const hits = [...document.querySelectorAll('.strike-point-panel, .match-dock, .strike-action-bar')]
            .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left < d.right - 1 && r.right > d.left + 1 && r.top < d.bottom - 1 && r.bottom > d.top + 1; })
            .map(e => `${e.className.split(' ')[0]} (details ${Math.round(d.top)}-${Math.round(d.bottom)}, ${Math.round(e.getBoundingClientRect().top)}-${Math.round(e.getBoundingClientRect().bottom)})`);
          return { open: identity.open, hits, height: d.height, inside: d.top >= 0 && d.bottom <= innerHeight, rect: `${Math.round(d.left)},${Math.round(d.top)}-${Math.round(d.right)},${Math.round(d.bottom)}` };
        });
        assert.ok(details.open, 'Piece details did not expand');
        assert.ok(details.inside, 'Expanded piece details leave the viewport');
        assert.ok(details.height >= 40, `Expanded piece details collapse to ${Math.round(details.height)}px`);
        assert.deepEqual(details.hits, [], `Expanded piece details overlap ${details.hits.join(', ')}`);
        await tap('.piece-identity summary');
        await page.waitForTimeout(200);
        console.log(`${id}: expanded details ${details.rect}`);
      }
      await tap('[data-action="launch"]');
      await page.waitForTimeout(300);
      const seats = await page.locator('.match-seat').evaluateAll(es => es.map(e => getComputedStyle(e).visibility));
      assert.deepEqual(seats, ['visible', 'visible'], 'Seats stay hidden after the strike panel closes');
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
assert.deepEqual(failures, [], `Strike panel layout checks failed:\n${failures.join('\n')}`);
console.log('PASS strike panel layout browser checks');
