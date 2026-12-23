// Requires Playwright (or PLAYWRIGHT_MODULE pointing to an existing installation).
// Run from web: node src/tools/match-narrow-landscape-browser-check.mjs [--webkit]
// Short phone landscape (iPhone SE, 568x320, and 640x320) must keep a usable board and every match control on screen, apart.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const pw = process.env.PLAYWRIGHT_MODULE;
const { chromium, webkit, devices } = await import(pw ? (pw.startsWith('file:') ? pw : pathToFileURL(resolve(pw)).href) : 'playwright');
const useWebkit = process.argv.includes('--webkit');
const webRoot = fileURLToPath(new URL('../..', import.meta.url));
const port = Number(process.env.MATCH_NARROW_QA_PORT || 5214);
const server = await createServer({ root: webRoot, mode: 'staging', logLevel: 'error',
  ...(process.env.QA_VITE_CACHE ? { cacheDir: process.env.QA_VITE_CACHE } : {}),
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
  plugins: [{ name: 'match-narrow-observation', enforce: 'pre', transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/input.ts')) return;
    // Expose read-only piece hit points in this test server; input and physics stay unchanged.
    const marker = '  policy.onModeChanged(initialMode);';
    assert.ok(code.includes(marker), 'Input runtime observation marker changed');
    return code.replace(marker, `${marker}
window.__matchSelectedPiece = () => runtime.aimRuntime.selectedPieceId;
window.__matchNarrowQA = prefix => [...sceneRuntime.pieceMeshes].filter(([id, m]) => m.visible && id.startsWith(prefix)).map(([id, m]) => {
  const v = sceneRuntime.renderer.domElement.getBoundingClientRect();
  m.geometry.computeBoundingBox();
  const q = m.geometry.boundingBox.getCenter(m.position.clone()).applyMatrix4(m.matrixWorld).project(sceneRuntime.camera);
  // Check the same whole CSS pixel the browser will receive on touch.
  const x = Math.round(v.left + (q.x + 1) * v.width / 2), y = Math.round(v.top + (1 - q.y) * v.height / 2);
  for (const dy of [0, -3, 3, -6, 6, -12, -18, -24, -30, -36, -42]) if (raycastNearestPiece(runtime, { clientX: x, clientY: y + dy }) === id) return { id, x, y: y + dy };
  return null;
}).filter(Boolean);`);
  } }],
});
await server.listen();
const browser = await (useWebkit ? webkit : chromium).launch({ headless: true, ...(useWebkit ? {} : { channel: process.env.QA_BROWSER_CHANNEL ?? 'msedge' }) });
const CONTROLS = ['.match-seat', '.match-dock', '.return-menu-button', '.aim-parameters', '.piece-identity', '.strike-point-panel', '.king-swap-banner', '.feedback-stage-tip', '.input-mode-toggle', '.match-strength'];
const failures = [];
async function openGame(page, stage = false) {
  const origin = `http://127.0.0.1:${port}`;
  await page.context().route('**/*', r => new URL(r.request().url()).origin === origin && !r.request().redirectedFrom() ? r.continue() : r.abort());
  await page.context().routeWebSocket('**/*', socket => socket.close());
  const decline = page.locator('#play-consent button[value=no]');
  if (!stage) await page.addLocatorHandler(decline, () => decline.click());
  await page.goto(origin + (stage ? '/?playtest=1' : '/'));
  if (stage) {
    await decline.or(page.locator('.tutorial-skip-button')).first().waitFor({ timeout: 30000 });
    if (await decline.isVisible()) await decline.click();
  }
}
try {
  for (const [width, height] of [[568, 320], [640, 320]]) for (const mode of ['stage', 'hotseat']) {
    const id = `${useWebkit ? 'webkit' : 'chromium'} ${mode} ${width}x${height} ru`;
    const context = await browser.newContext({ ...devices['iPhone 13 landscape'], viewport: { width, height }, screen: { width, height }, serviceWorkers: 'block' });
    // A returning player opens the lobby for hotseat; the first visit runs the playtest stage.
    await context.addInitScript(returning => {
      localStorage.setItem('app_language', 'ru');
      if (returning) localStorage.setItem('ca_logged_in_user', 'true');
    }, mode === 'hotseat');
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const tap = selector => page.locator(selector).filter({ visible: true }).first().tap();
    // Seats ignore pointer events, so elementFromPoint cannot see them; compare painted rectangles instead.
    const check = async state => {
      const v = await page.evaluate(({ CONTROLS, state }) => {
        const shown = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
        const name = e => e.className.split(' ')[0] + (e.dataset.owner ? `[${e.dataset.owner}]` : '');
        const problems = [];
        const canvas = document.querySelector('#app > .game-canvas').getBoundingClientRect();
        if (canvas.height < innerHeight * 0.45) problems.push(`board ${Math.round(canvas.height)}px tall`);
        const items = CONTROLS.flatMap(s => [...document.querySelectorAll(s)]).filter(shown);
        for (const e of items) {
          const r = e.getBoundingClientRect();
          if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) problems.push(`${name(e)} off screen`);
        }
        for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
          if (items[i].contains(items[j]) || items[j].contains(items[i])) continue;
          const a = items[i].getBoundingClientRect(), b = items[j].getBoundingClientRect();
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (w > 1 && h > 1) problems.push(`${name(items[i])} overlaps ${name(items[j])} by ${Math.round(w)}x${Math.round(h)}`);
        }
        if (state === 'opening') {
          const meter = document.querySelector('.match-strength');
          if (!shown(meter) || meter.scrollWidth > meter.clientWidth + 1 ||
              meter.clientWidth <= meter.querySelector('.match-strength-label').offsetWidth) problems.push('power value clipped');
          if (innerWidth > visualViewport.width + 1) problems.push('opening wider than screen');
        }
        const strikePanel = document.querySelector('.strike-point-panel');
        for (const seat of document.querySelectorAll('.match-seat')) {
          if (!shown(seat)) { if (strikePanel.hidden || seat !== seat.parentElement.firstElementChild) problems.push(`${name(seat)} hidden`); continue; }
          const s = seat.getBoundingClientRect();
          for (const part of ['.player-banner-name', '.seat-score b', '.seat-turn']) {
            const e = seat.querySelector(part), r = e?.getBoundingClientRect();
            if (!e || !shown(e) || !e.textContent.trim() || r.left < s.left - 0.5 || r.right > s.right + 0.5 || r.bottom > s.bottom + 0.5) problems.push(`${name(seat)} ${part} not shown`);
          }
        }
        for (const e of document.querySelectorAll('.match-dock button, .classic-cancel-btn, .strike-point-panel button, .return-menu-button')) {
          if (!shown(e)) continue;
          const r = e.getBoundingClientRect();
          if (r.width < 43.5 || r.height < 43.5) problems.push(`${e.dataset.action || e.dataset.mode || name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`);
          if (e.scrollWidth > e.clientWidth + 1) problems.push(`${e.dataset.action || e.dataset.mode || name(e)} text clipped`);
        }
        const text = document.querySelector('.aim-parameters .strike-feedback');
        if (text && shown(text) && text.scrollWidth > text.clientWidth + 1) problems.push('aim parameters text clipped');
        const expected = { selected: '.strike-action-bar', details: '.piece-identity[open]', strike: '.strike-point-panel', expanded: '.piece-identity[open]', drag: '.classic-cancel-control', swap: '.king-swap-banner' }[state];
        if (expected && !shown(document.querySelector(expected))) problems.push(`${expected} not shown`);
        return problems;
      }, { CONTROLS, state });
      if (v.length) failures.push(`${id} ${state}: ${v.join('; ')}`);
      else console.log(`PASS ${id} ${state}`);
    };
    const select = async prefix => {
      const pieces = await page.evaluate(prefix => window.__matchNarrowQA(prefix), prefix);
      const piece = pieces.sort((a, b) => Math.hypot(a.x - width / 2, a.y - height / 2) - Math.hypot(b.x - width / 2, b.y - height / 2))[0];
      assert.ok(piece, `No tappable ${prefix} piece`);
      await page.touchscreen.tap(piece.x, piece.y);
      await page.waitForTimeout(700);
      return piece;
    };
    try {
      await openGame(page, mode === 'stage');
      if (mode === 'stage') {
        await tap('.tutorial-skip-button');
      } else {
        await tap('[data-game-mode="hotseat"]');
        await tap('[data-map-id="classic"]');
        await tap('[data-map-action="start"]');
      }
      await page.locator('.match-seat').first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(1500);
      if (mode === 'stage') {
        await page.locator('.feedback-stage-tip').waitFor();
        await check('opening');
      }
      await tap('[data-mode="billiards"]');
      await page.waitForTimeout(300);
      await check('idle');
      // Aiming hides pieces between the camera and the selection, so pick the king first.
      if (mode === 'hotseat') {
        await select('white-king');
        await tap('[data-action="swap"]');
        await page.waitForTimeout(300);
        await check('swap');
        await tap('[data-action="swap"]');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }
      await select('white-pawn');
      await check('selected');
      // Details opened before Strike share the screen with both seats.
      await tap('.piece-identity summary');
      await page.waitForTimeout(250);
      await check('details');
      await tap('.piece-identity summary');
      await page.waitForTimeout(250);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      // The classic dock is shared by every match mode. In emulated WebKit a hotseat mouse press
      // at 320px height never starts a classic aim, also on the unchanged layout, so drag the stage only.
      if (mode === 'stage') {
        await tap('[data-mode="classic"]');
        await page.waitForTimeout(600);
        const [dragged] = (await page.evaluate(() => window.__matchNarrowQA('white-pawn')))
          .sort((a, b) => Math.hypot(a.x - width / 2, a.y - height / 2) - Math.hypot(b.x - width / 2, b.y - height / 2));
        assert.ok(dragged, 'No pawn to drag');
        await page.mouse.move(dragged.x, dragged.y);
        await page.mouse.down();
        await page.mouse.move(dragged.x, dragged.y + 20, { steps: 6 });
        await page.locator('.classic-cancel-control').waitFor({ timeout: 2000 }).catch(() => {});
        await check('drag');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await page.waitForTimeout(300);
        await tap('[data-mode="billiards"]');
        await page.waitForTimeout(600);
      }
      await select('white-pawn');
      await tap('[data-action="strike"]');
      await page.waitForTimeout(450);
      await check('strike');
      if (await page.locator('.piece-identity summary').isVisible()) {
        await tap('.piece-identity summary');
        await page.waitForTimeout(250);
        await check('expanded');
      }
    } catch (error) {
      failures.push(`${id}: ${error.message.split('\n')[0]}`);
    } finally {
      await context.close();
    }
  }
  // Shrinking below the minimum cancels a classic drag but keeps the piece selected. Back at the 550x424 near-square
  // minimum, where the board is a few rows tall, the retained piece card must leave the player's pawns tappable.
  {
    const id = `${useWebkit ? 'webkit' : 'chromium'} hotseat classic drag resized to 550x424 ru`;
    const context = await browser.newContext({ viewport: { width: 600, height: 450 }, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await context.addInitScript(() => {
      localStorage.setItem('app_language', 'ru');
      localStorage.setItem('ca_logged_in_user', 'true');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const click = selector => page.locator(selector).filter({ visible: true }).first().click();
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
    try {
      await openGame(page);
      await click('[data-game-mode="hotseat"]');
      await click('[data-map-id="classic"]');
      await click('[data-map-action="start"]');
      await page.locator('.match-seat').first().waitFor({ timeout: 30000 });
      await page.waitForTimeout(1500);
      if (await page.locator('[data-mode="classic"][aria-pressed="false"]').filter({ visible: true }).count()) await click('[data-mode="classic"]');
      await page.waitForTimeout(600);
      const [pawn] = await page.evaluate(() => window.__matchNarrowQA('white-pawn'));
      assert.ok(pawn, 'No pawn to drag');
      await page.mouse.move(pawn.x, pawn.y);
      await page.mouse.down();
      await page.mouse.move(pawn.x, pawn.y + 20, { steps: 6 });
      await page.locator('.classic-cancel-control').waitFor({ timeout: 2000 });
      await page.setViewportSize({ width: 549, height: 320 });
      await page.locator('.min-size-notice').waitFor();
      await page.mouse.up();
      await page.setViewportSize({ width: 550, height: 424 });
      await page.locator('.min-size-notice').waitFor({ state: 'hidden' });
      await page.waitForTimeout(800);
      await settle();
      const pawns = await page.evaluate(() => window.__matchNarrowQA('white-pawn').map(p => {
        const at = document.elementFromPoint(p.x, p.y);
        return `${p.id} ${at === document.querySelector('#app > .game-canvas') ? 'tappable' : `under ${at?.className || at?.tagName}`}`;
      }));
      assert.ok(pawns.length > 0, 'No white pawn on the board');
      const covered = pawns.filter(p => !p.endsWith('tappable'));
      assert.deepEqual(covered, [], `Pawns are covered: ${covered.join(', ')}`);

      // A direct resize keeps the card visible. Touch can snap to its summary even when elementFromPoint sees the board.
      await page.setViewportSize({ width: 600, height: 450 });
      await page.waitForTimeout(800);
      const last = await page.evaluate(() => window.__matchNarrowQA('white-pawn').at(-1));
      await page.touchscreen.tap(last.x, last.y);
      await page.locator('.piece-identity:not([open])').waitFor();
      assert.equal(await page.evaluate(() => window.__matchSelectedPiece()), last.id);
      await page.setViewportSize({ width: 550, height: 424 });
      await page.waitForTimeout(800);
      await settle();
      const targets = await page.evaluate(() => window.__matchNarrowQA('white-pawn'));
      assert.equal(targets.length, 8, 'Expected eight white pawn hit points');
      for (const input of ['touch', 'mouse']) {
        for (const target of targets) {
          if (input === 'touch') await page.touchscreen.tap(target.x, target.y);
          else await page.mouse.click(target.x, target.y);
          await settle();
          assert.equal(await page.evaluate(() => window.__matchSelectedPiece()), target.id, `${input} missed ${target.id}`);
          assert.equal(await page.locator('.piece-identity').evaluate(e => e.open), false, `${input} opened the piece card`);
        }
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
assert.deepEqual(failures, [], `Narrow landscape match layout checks failed:\n${failures.join('\n')}`);
console.log('PASS narrow landscape match layout browser checks');
