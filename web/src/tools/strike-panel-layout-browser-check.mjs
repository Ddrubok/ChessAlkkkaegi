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
    if (id.replaceAll('\\', '/').endsWith('/src/main.ts')) {
      const menuMarker = 'setMainMenuReady(menuRuntime, true);';
      assert.ok(code.includes(menuMarker), 'Main menu observation marker changed');
      return code.replace(menuMarker, `window.__startAdvancedTutorialQA = async (step) => { await startModeAction("tutorial", step, "advanced"); hideMainMenuAfterModeStart(menuRuntime); };
${menuMarker}`);
    }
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
}).filter(Boolean);
window.__dockQA = {
  pieces: () => [...sceneRuntime.pieceMeshes].filter(([, m]) => m.visible).map(([id, m]) => {
    const v = sceneRuntime.renderer.domElement.getBoundingClientRect();
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const q = m.geometry.boundingBox.getCenter(m.position.clone()).applyMatrix4(m.matrixWorld).project(sceneRuntime.camera);
    const x = v.left + (q.x + 1) * v.width / 2, y = v.top + (1 - q.y) * v.height / 2;
    for (const dy of [0, -6, -12, 6]) if (raycastNearestPiece(runtime, { clientX: x, clientY: y + dy }) === id) return { id, x, y: y + dy };
    return null;
  }).filter(Boolean),
  selected: () => runtime.aimRuntime.selectedPieceId ?? null,
  idle: () => !runtime.cameraTransition && !runtime.policy.isInputBlocked(),
};`);
  } }],
});
await server.listen();
const browser = await (useWebkit ? webkit : chromium).launch({ headless: true, ...(useWebkit ? {} : { channel: process.env.QA_BROWSER_CHANNEL ?? 'msedge' }) });
const failures = [];
try {
  for (const [width, height, lang = 'en'] of [[740, 360], [667, 375], [600, 450, 'de'], [844, 390], [720, 545, 'de'], [1024, 768], [1280, 720], [390, 844], [360, 640], [412, 915], [768, 1024], [320, 568], [667, 375, 'ru']]) {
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
      await page.waitForFunction(() => window.__dockQA.idle());
      const pawns = await page.evaluate(() => window.__strikeLayoutQA());
      const pawn = pawns.sort((a, b) => Math.abs(a.x - width / 2) - Math.abs(b.x - width / 2))[0];
      assert.ok(pawn, 'No tappable white pawn');
      await page.touchscreen.tap(pawn.x, pawn.y);
      await page.waitForFunction(() => window.__dockQA.selected());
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
          .filter(shown).filter(e => { const r = e.getBoundingClientRect(); return r.left < p.right - 0.5 && r.right > p.left + 0.5 && r.top < p.bottom - 0.5 && r.bottom > p.top + 0.5; })
          .map(e => e.className.split(' ')[0] + (e.dataset.owner ? `[${e.dataset.owner}]` : ''));
        // Portrait seats grow with their text; the piece card below them must not slide under them.
        const card = document.querySelector('.piece-identity');
        const c = card.getBoundingClientRect();
        const cardUnder = shown(card) ? [...document.querySelectorAll('.match-seat')].filter(shown)
          .filter(e => { const r = e.getBoundingClientRect(); return r.left < c.right - 0.5 && r.right > c.left + 0.5 && r.top < c.bottom - 0.5 && r.bottom > c.top + 0.5; })
          .map(e => `seat ${Math.round(e.getBoundingClientRect().bottom)} over card ${Math.round(c.top)}`) : [];
        return { open: !panel.hidden, inside: p.left >= 0 && p.top >= 0 && p.right <= innerWidth && p.bottom <= innerHeight,
          covering, cardUnder, marker: !marker.hidden && marker.getBoundingClientRect().width > 0 };
      });
      assert.ok(layout.open, 'Strike panel did not open');
      assert.ok(layout.inside, 'Strike panel leaves the viewport');
      assert.deepEqual(layout.covering, [], `Strike panel is painted over by ${layout.covering.join(', ')}`);
      assert.deepEqual(layout.cardUnder, [], `Piece card is painted over: ${layout.cardUnder.join(', ')}`);
      assert.ok(layout.marker, 'Chosen strike point is not shown');
      // Expanded piece details must stay clear of the strike panel, the seats, the shot readout and the action dock.
      if (await page.locator('.piece-identity summary').isVisible()) {
        await tap('.piece-identity summary');
        await page.waitForTimeout(250);
        const details = await page.evaluate(() => {
          const identity = document.querySelector('.piece-identity');
          const d = identity.getBoundingClientRect();
          const hits = [...document.querySelectorAll('.strike-point-panel, .match-dock, .strike-action-bar, .match-seat, .aim-parameters')]
            .filter(e => getComputedStyle(e).visibility !== 'hidden')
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
      // A classic drag shows the power chip beside the cancel button in the match dock.
      await tap('[data-mode="classic"]');
      await page.waitForTimeout(400);
      const dragFrom = (await page.evaluate(() => window.__strikeLayoutQA())).sort((a, b) => Math.abs(a.x - width / 2) - Math.abs(b.x - width / 2))[0];
      assert.ok(dragFrom, 'No pawn to drag in classic mode');
      if (!await page.evaluate(() => window.__dockQA.selected())) {
        await page.touchscreen.tap(dragFrom.x, dragFrom.y);
        await page.waitForTimeout(500);
      }
      await page.mouse.move(dragFrom.x, dragFrom.y);
      await page.mouse.down();
      await page.mouse.move(dragFrom.x, dragFrom.y + 20, { steps: 6 });
      await page.waitForTimeout(200);
      const drag = await page.evaluate(() => {
        const box = e => { const r = e?.getBoundingClientRect(); return r && r.width && r.height ? r : null; };
        const power = document.querySelector('.aim-power'), cancel = box(document.querySelector('.classic-cancel-control'));
        const p = box(power);
        return { shown: !!(p && cancel), spill: power ? power.scrollHeight - power.clientHeight : 0,
          overlap: !!(p && cancel) && p.left < cancel.right - 0.5 && cancel.left < p.right - 0.5 && p.top < cancel.bottom - 0.5 && cancel.top < p.bottom - 0.5,
          rects: p && cancel ? `power ${Math.round(p.left)}-${Math.round(p.right)}, cancel ${Math.round(cancel.left)}-${Math.round(cancel.right)}` : '' };
      });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      assert.ok(drag.shown, 'Classic drag did not show the power chip and the cancel button');
      assert.ok(!drag.overlap, `Cancel button covers the power chip: ${drag.rects}`);
      assert.ok(drag.spill <= 0, `Power chip text spills ${drag.spill}px past the chip`);
      console.log(`PASS ${id}`);
    } catch (error) {
      failures.push(`${id}: ${error.message.split('\n')[0]}`);
    } finally {
      await context.close();
    }
  }
  // Puzzle and weekly runs use the default HUD dock: the power chip, elevation dial, strike panel,
  // piece card and action bar must not cover one another. Russian has the tallest elevation readout.
  // Every size starts its own run: a weekly turn lasts 20s and launches by itself when it runs out.
  const dockSizes = [[667, 375], [740, 360], [844, 390], [1280, 720], [390, 844], [360, 640], [375, 667], [412, 915], [768, 1024], [320, 568], [320, 581]];
  // A selected king shows four actions, a two-row dock in narrow portrait, which leaves the least room for opened details.
  for (const [mode, width, height, pieceType = ''] of [...dockSizes.map(s => ['puzzle', ...s]), ...[...dockSizes, [520, 320], [568, 320], [320, 568, 'king'], [320, 581, 'king']].map(s => ['weekly', ...s])]) {
    const id = `${useWebkit ? 'webkit' : 'chromium'} ${mode} ${pieceType ? pieceType + ' ' : ''}${width}x${height} ru`;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block' });
    await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.addInitScript(() => {
      localStorage.setItem('app_language', 'ru');
      localStorage.setItem('ca_logged_in_user', 'true');
      localStorage.setItem('ca_local_nickname', 'Player');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const click = selector => page.locator(selector).filter({ visible: true }).first().click();
    const settle = () => page.evaluate(async () => {
      await Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const ready = async () => { await page.waitForFunction(() => window.__dockQA?.idle()); await settle(); };
    const select = async (type = '') => {
      if (await page.evaluate(() => window.__dockQA.selected())) return true;
      for (const piece of (await page.evaluate(() => window.__dockQA.pieces())).filter(p => !type || p.id.startsWith(`white-${type}`))) {
        await page.touchscreen.tap(piece.x, piece.y);
        await settle();
        if (await page.evaluate(() => window.__dockQA.selected())) return true;
      }
      return false;
    };
    const rects = () => page.evaluate(() => {
      const box = selector => {
        const e = document.querySelector(selector);
        if (!e || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') return null;
        const r = e.getBoundingClientRect();
        return r.width && r.height ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
      };
      return { bar: box('.strike-action-bar'), elevation: box('.aim-elevation'), panel: box('.strike-point-panel'),
        card: box('.piece-identity'), power: box('.aim-power'), cancel: box('.classic-cancel-control'), readout: box('.aim-parameters'),
        weekly: box('.weekly-challenge-hud'), width: innerWidth };
    });
    const overlap = (a, b) => !!a && !!b && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    // Puzzles are untimed; a timed step needs a ready turn that cannot run out before the step ends.
    const requireTurn = async (seconds, step) => {
      const left = await page.evaluate(() => {
        const timer = document.querySelector('.turn-hud-timer-text');
        return timer?.getClientRects().length ? parseFloat(timer.textContent) : Infinity;
      });
      assert.ok(left >= seconds, `${step} needs ${seconds}s of the turn, ${left}s left`);
    };
    const detailLines = () => page.evaluate(() => {
      const card = document.querySelector('.piece-identity'), text = card.querySelector('p');
      if (!text) return 0;
      const c = card.getBoundingClientRect(), t = text.getBoundingClientRect();
      return Math.floor((Math.min(c.bottom - card.clientTop, t.bottom) - t.top) / parseFloat(getComputedStyle(text).lineHeight));
    });
    try {
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.locator('.main-menu-panel.lobby-fit').waitFor({ timeout: 90000 });
      if (mode === 'puzzle') {
        await click('#menu-puzzle-btn');
        await click('[data-puzzle-id="P02"]');
        await click('[data-action="start"]');
      } else {
        await click('[data-open-weekly-challenge]');
        await click('[data-weekly-action="practice"]');
      }
      await ready();
      await requireTurn(12, 'Aiming and striking');
      if (await page.locator('[data-mode="billiards"][aria-pressed="false"]').filter({ visible: true }).count()) {
        await click('[data-mode="billiards"]');
        await ready();
      }
      assert.ok(await select(pieceType), `No selectable ${pieceType || 'piece'}`);
      if (pieceType) assert.equal(await page.locator('.strike-action-bar > :not([hidden])').count(), 4, 'The selected king does not show four actions');
      const problems = [];
      const aiming = await rects();
      // The weekly HUD and the piece card share the board's upper left; the card sits below the HUD.
      if (overlap(aiming.card, aiming.weekly)) problems.push('piece card covers the weekly HUD');
      if (overlap(aiming.readout, aiming.elevation)) problems.push('elevation dial covers the shot readout');
      // Opened details stay readable: two lines of text at least, clear of the readout, the dock, the strike panel and the weekly HUD.
      const openDetails = async state => {
        if (!await page.locator('.piece-identity summary').filter({ visible: true }).count()) return;
        await click('.piece-identity summary');
        await settle();
        const open = await rects();
        if (!await page.evaluate(() => document.querySelector('.piece-identity').open)) problems.push(`${state}: piece details did not open`);
        for (const [name, other] of [['shot readout', open.readout], ['action bar', open.bar], ['strike panel', open.panel], ['weekly HUD', open.weekly]])
          if (overlap(open.card, other)) problems.push(`${state}: opened piece details cover the ${name}`);
        const lines = await detailLines();
        if (lines < 2) problems.push(`${state}: opened piece details show ${lines} lines of text`);
        await click('.piece-identity summary');
        await settle();
      };
      await openDetails('aiming');
      await click('[data-action="strike"]');
      await settle();
      const strike = await rects();
      assert.ok(strike.panel, 'Strike panel did not open');
      if (overlap(strike.elevation, strike.panel)) problems.push('elevation dial covers the strike panel');
      if (overlap(strike.card, strike.panel)) problems.push('piece card covers the strike panel');
      if (overlap(strike.readout, strike.panel)) problems.push('shot readout covers the strike panel');
      if (overlap(strike.weekly, strike.panel)) problems.push('weekly HUD covers the strike panel');
      if (overlap(strike.card, strike.weekly)) problems.push('piece card covers the weekly HUD while striking');
      if (overlap(strike.bar, strike.elevation)) problems.push('action bar covers the elevation dial');
      if (overlap(strike.readout, strike.bar)) problems.push('shot readout covers the action bar');
      await openDetails('striking');
      // Without a puzzle rail nothing sits right of the action bar, so it only stops at its own maximum width.
      if (mode === 'weekly' && width > height && strike.bar.right - strike.bar.left < Math.min(600, width - strike.bar.left - 12) - 1) problems.push('action bar leaves an empty right column');
      await click('[data-action="launch"]');
      await settle();
      await click('[data-mode="classic"]');
      await ready();
      await requireTurn(3, 'Classic drag');
      assert.ok(await select(), 'No selectable piece in classic mode');
      const piece = await page.evaluate(() => window.__dockQA.pieces().find(p => p.id === window.__dockQA.selected()));
      assert.ok(piece, 'Selected piece is not tappable');
      await page.mouse.move(piece.x, piece.y);
      await page.mouse.down();
      await page.mouse.move(piece.x, piece.y + 20, { steps: 6 });
      await settle();
      const drag = await rects();
      await page.keyboard.press('Escape');
      await page.mouse.up();
      assert.ok(drag.cancel && drag.power, `Classic drag did not show cancel and power ${JSON.stringify(drag)}`);
      if (overlap(drag.cancel, drag.power)) problems.push('cancel control covers the power chip');
      assert.deepEqual(problems, [], `${problems.join('; ')} ${JSON.stringify({ strike, drag })}`);
      console.log(`PASS ${id}`);
    } catch (error) {
      failures.push(`${id}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
    } finally {
      await context.close();
    }
  }
  // Hotseat seats carry two lines of text and grow below the board top; the selected piece's card must start below them.
  // The narrow puzzle top row holds the mode toggle and three 44px HUD buttons; Japanese has the widest toggle.
  for (const [check, width, height, lang] of [['hotseat', 412, 915, 'ru'], ['hotseat', 768, 1024, 'ru'], ['hotseat', 390, 844, 'ru'], ['hotseat', 320, 568, 'ru'],
    ['puzzle', 320, 568, 'ja'], ['puzzle', 320, 568, 'ru'], ['puzzle', 360, 640, 'ja']]) {
    const id = `${useWebkit ? 'webkit' : 'chromium'} ${check} ${width}x${height} ${lang}`;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block' });
    await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.addInitScript(lang => {
      localStorage.setItem('app_language', lang);
      localStorage.setItem('ca_logged_in_user', 'true');
      localStorage.setItem('ca_local_nickname', 'Player');
    }, lang);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const click = selector => page.locator(selector).filter({ visible: true }).first().click();
    try {
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.locator('.main-menu-panel.lobby-fit').waitFor({ timeout: 90000 });
      if (check === 'hotseat') {
        await click('[data-game-mode="hotseat"]');
        await click('[data-map-id="classic"]');
        await click('[data-map-action="start"]');
        await page.waitForFunction(() => window.__dockQA?.idle());
        await click('[data-mode="billiards"]');
        await page.waitForFunction(() => window.__dockQA?.idle());
        const pawn = (await page.evaluate(() => window.__strikeLayoutQA()))[0];
        assert.ok(pawn, 'No tappable white pawn');
        await page.touchscreen.tap(pawn.x, pawn.y);
        await page.waitForFunction(() => window.__dockQA.selected());
      } else {
        await click('#menu-puzzle-btn');
        await click('[data-puzzle-id="P02"]');
        await click('[data-action="start"]');
      }
      await page.waitForFunction(() => window.__dockQA?.idle());
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const problems = await page.evaluate(check => {
        const rect = e => { if (!e || getComputedStyle(e).visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
        const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        const out = [];
        if (check === 'hotseat') {
          const card = rect(document.querySelector('.piece-identity'));
          if (!card) return ['piece card is not shown'];
          for (const seat of document.querySelectorAll('.match-seat')) {
            const s = rect(seat);
            if (s && hit(card, s)) out.push(`seat ${Math.round(s.bottom)} over card ${Math.round(card.top)}`);
          }
          return out;
        }
        const buttons = [...document.querySelectorAll('.puzzle-ui-hud-bottom button')].map(rect).filter(Boolean);
        const toggle = [...document.querySelectorAll('.input-mode-toggle button')].map(rect).filter(Boolean);
        if (buttons.length !== 3) out.push(`${buttons.length} HUD buttons shown`);
        buttons.forEach((b, i) => {
          if (b.width < 43.5 || b.height < 43.5) out.push(`HUD button ${i} is ${Math.round(b.width)}x${Math.round(b.height)}`);
          if (b.left < -0.5 || b.right > innerWidth + 0.5) out.push(`HUD button ${i} leaves the viewport`);
          if (toggle.some(t => hit(b, t))) out.push(`HUD button ${i} covers the mode toggle`);
          if (buttons.some((o, j) => j !== i && hit(b, o))) out.push(`HUD button ${i} covers another HUD button`);
        });
        return out;
      }, check);
      assert.deepEqual(problems, [], problems.join('; '));
      console.log(`PASS ${id}`);
    } catch (error) {
      failures.push(`${id}: ${error.message.split('\n')[0]}`);
    } finally {
      await context.close();
    }
  }
  // Near the narrow and near-square hotseat minimums, opened details must keep clear of the seats, the readout and the dock,
  // with and without the strike panel, and the panel must keep a usable strike target above the readout.
  // 559x430 and 585x450 are exactly 13:10, where the near-square and the wide layouts meet; 558 and 560 sit either side.
  for (const [width, height, type] of [[568, 320, 'king'], [568, 320, 'pawn'], [600, 450, 'king'], [600, 450, 'pawn'], [550, 424, 'king'], [550, 424, 'pawn'],
    [558, 430, 'king'], [559, 430, 'king'], [559, 430, 'pawn'], [560, 430, 'king'], [585, 450, 'king'], [585, 450, 'pawn']]) {
    const id = `${useWebkit ? 'webkit' : 'chromium'} hotseat ${type} details ${width}x${height} ru`;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block' });
    await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.addInitScript(() => {
      localStorage.setItem('app_language', 'ru');
      localStorage.setItem('ca_logged_in_user', 'true');
      localStorage.setItem('ca_local_nickname', 'Player');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const click = selector => page.locator(selector).filter({ visible: true }).first().click();
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const check = state => page.evaluate(state => {
      const rect = e => { if (!e || getComputedStyle(e).visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
      const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      const span = r => `${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`;
      const identity = document.querySelector('.piece-identity'), card = rect(identity), panel = rect(document.querySelector('.strike-point-panel'));
      if (!card || !identity.open) return [`${state}: piece details are not open`];
      const out = [];
      const board = rect(document.querySelector('#app > .game-canvas'));
      if (matchMedia('(max-aspect-ratio: 13/10) and (orientation: landscape)').matches && board && hit(card, board)) {
        out.push(`${state}: details ${span(card)} cover the board ${span(board)}`);
      }
      const others = [...document.querySelectorAll('.match-seat')].map(e => ['seat', e]).concat([['shot readout', '.aim-parameters'], ['mode toggle', '.input-mode-toggle'], ['action bar', '.strike-action-bar'], ['cancel control', '.classic-cancel-control']].map(([n, s]) => [n, document.querySelector(s)]));
      for (const [name, e] of others) { const r = rect(e); if (r && hit(card, r)) out.push(`${state}: details ${span(card)} cover the ${name} ${span(r)}`); }
      if (card.top < 0 || card.bottom > innerHeight) out.push(`${state}: details leave the viewport`);
      if (card.width < 100 || identity.scrollWidth > identity.clientWidth + 1) out.push(`${state}: details ${span(card)} are ${Math.round(card.width)}px wide, ${identity.scrollWidth - identity.clientWidth}px of text cut off`);
      const text = identity.querySelector('p');
      const lines = text ? Math.floor((Math.min(card.bottom - identity.clientTop, text.getBoundingClientRect().bottom) - text.getBoundingClientRect().top) / parseFloat(getComputedStyle(text).lineHeight)) : 0;
      // Long translations may scroll, but the first line must be visible.
      if (lines < 1) out.push(`${state}: details show no line of text`);
      if (panel) {
        if (hit(card, panel)) out.push(`${state}: details cover the strike panel`);
        for (const [name, e] of others) { const r = rect(e); if (r && name !== 'action bar' && hit(panel, r)) out.push(`${state}: strike panel ${span(panel)} covers the ${name} ${span(r)}`); }
        const target = rect(document.querySelector('.strike-point-panel-canvas'));
        if (!target || target.height < 40) out.push(`${state}: strike target is ${target ? Math.round(target.height) : 0}px tall`);
      }
      return out;
    }, state);
    try {
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.locator('.main-menu-panel.lobby-fit').waitFor({ timeout: 90000 });
      await click('[data-game-mode="hotseat"]');
      await click('[data-map-id="classic"]');
      await click('[data-map-action="start"]');
      await page.waitForFunction(() => window.__dockQA?.idle());
      await click('[data-mode="billiards"]');
      await page.waitForFunction(() => window.__dockQA?.idle());
      const piece = (await page.evaluate(() => window.__dockQA.pieces())).find(p => p.id.startsWith(`white-${type}`));
      assert.ok(piece, `No tappable white ${type}`);
      await page.touchscreen.tap(piece.x, piece.y);
      await page.waitForFunction(() => window.__dockQA.selected());
      await settle();
      await click('.piece-identity summary');
      await settle();
      const problems = await check('aiming');
      await click('.piece-identity summary');
      await click('[data-action="strike"]');
      await settle();
      await click('.piece-identity summary');
      await settle();
      problems.push(...await check('striking'));
      assert.deepEqual(problems, [], problems.join('; '));
      console.log(`PASS ${id}`);
    } catch (error) {
      failures.push(`${id}: ${error.message.split('\n')[0]}`);
    } finally {
      await context.close();
    }
  }
  // Short-landscape advanced steps squeeze the dock between the strike panel and the coach column.
  // Portrait steps stack the coach above the strike panel, readout and dock.
  // From 581px tall the dial row moves under the action bar, so 320x581 and 320x600 stack differently from 320x568.
  for (const [width, height] of [[568, 320], [600, 320], [640, 320], [320, 568], [320, 581], [320, 600], [360, 640], [375, 667], [390, 844]]) {
    for (const step of [4, 5]) {
      const id = `${useWebkit ? 'webkit' : 'chromium'} advanced step ${step} ${width}x${height} ru`;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
      await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
      await context.addInitScript(() => {
        localStorage.setItem('app_language', 'ru');
        localStorage.setItem('ca_logged_in_user', 'true');
        localStorage.setItem('ca_local_nickname', 'Player');
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const dock = () => page.evaluate(() => {
        const box = selector => {
          const e = document.querySelector(selector);
          if (!e || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') return null;
          const r = e.getBoundingClientRect();
          return r.width && r.height ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right } : null;
        };
        const panel = document.querySelector('.strike-point-panel');
        return { coach: box('.tutorial-coach-card'), readout: box('.aim-parameters'), bar: box('.strike-action-bar'), elevation: box('.aim-elevation'), panel: box('.strike-point-panel'),
          target: box('.strike-point-panel-canvas'), panelSpill: panel ? panel.scrollHeight - panel.clientHeight : 0 };
      });
      try {
        await page.goto(`http://127.0.0.1:${port}/`);
        await page.waitForFunction(() => window.__startAdvancedTutorialQA, null, { timeout: 90000 });
        await page.evaluate(step => window.__startAdvancedTutorialQA(step), step);
        await page.waitForFunction(() => window.__dockQA?.idle());
        await settle();
        if (await page.locator('[data-mode="billiards"][aria-pressed="false"]').filter({ visible: true }).count()) {
          await page.locator('[data-mode="billiards"]').filter({ visible: true }).first().click();
          await page.waitForFunction(() => window.__dockQA.idle());
          await settle();
        }
        let selected = !!await page.evaluate(() => window.__dockQA.selected());
        for (const piece of selected ? [] : await page.evaluate(() => window.__dockQA.pieces())) {
          await page.touchscreen.tap(piece.x, piece.y);
          await settle();
          if ((selected = !!await page.evaluate(() => window.__dockQA.selected()))) break;
        }
        assert.ok(selected, 'No selectable piece');
        const aiming = await dock();
        await page.locator('[data-action="strike"]').filter({ visible: true }).first().click();
        await settle();
        const striking = await dock();
        for (const [state, { coach, readout, bar, panel }] of [['aiming', aiming], ['strike panel open', striking]]) {
          assert.ok(readout && bar, `${state}: shot readout or action bar is not shown`);
          assert.ok(readout.bottom <= bar.top + 0.5, `${state}: shot readout ${Math.round(readout.top)}-${Math.round(readout.bottom)} covers the action bar from ${Math.round(bar.top)}`);
          for (const [name, r] of [['shot readout', readout], ['strike panel', panel], ['action bar', bar]])
            if (coach && r && coach.left < r.right - 0.5 && r.left < coach.right - 0.5 && coach.top < r.bottom - 0.5 && r.top < coach.bottom - 0.5)
              assert.fail(`${state}: coach card ${Math.round(coach.top)}-${Math.round(coach.bottom)} covers the ${name} ${Math.round(r.top)}-${Math.round(r.bottom)}`);
        }
        const canvas = await page.evaluate(() => document.querySelector('#app > .game-canvas').getBoundingClientRect().height);
        assert.ok(canvas >= Math.min(width, height) * 0.22, `Board canvas is ${Math.round(canvas)}px of ${width}x${height}`);
        assert.ok(striking.panel, 'Strike panel did not open');
        const { panel: p, readout: r } = striking;
        assert.ok(!(p.left < r.right - 0.5 && r.left < p.right - 0.5 && p.top < r.bottom - 0.5 && r.top < p.bottom - 0.5),
          `Shot readout ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)} covers the strike panel ${Math.round(p.left)},${Math.round(p.top)}-${Math.round(p.right)},${Math.round(p.bottom)}`);
        assert.ok(striking.panelSpill <= 1, `Strike panel content spills ${striking.panelSpill}px past the panel`);
        const targetHeight = striking.target ? striking.target.bottom - striking.target.top : 0;
        assert.ok(targetHeight >= 40, `Strike target is ${Math.round(targetHeight)}px tall`);
        // Under two action rows the dial moves beside the panel rather than below it.
        const e = striking.elevation;
        assert.ok(!e || !(p.left < e.right - 0.5 && e.left < p.right - 0.5 && p.top < e.bottom - 0.5 && e.top < p.bottom - 0.5),
          `Strike panel ${Math.round(p.left)},${Math.round(p.top)}-${Math.round(p.right)},${Math.round(p.bottom)} covers the elevation dial ${Math.round(e?.left)},${Math.round(e?.top)}-${Math.round(e?.right)},${Math.round(e?.bottom)}`);
        console.log(`PASS ${id}`);
      } catch (error) {
        failures.push(`${id}: ${error.message.split('\n')[0]}`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
assert.deepEqual(failures, [], `Strike panel layout checks failed:\n${failures.join('\n')}`);
console.log('PASS strike panel layout browser checks');
