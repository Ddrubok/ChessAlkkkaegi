// Requires Playwright (or PLAYWRIGHT_MODULE pointing to an existing installation).
// Run from web: node src/tools/min-size-notice-browser-check.mjs [--webkit]
// Optional: MIN_SIZE_QA_LANG (default en), MIN_SIZE_QA_MODES (comma list), MIN_SIZE_QA_SHOTS (screenshot directory).
// Gameplay below its mode's minimum viewport shows a blocking notice instead of a broken layout, and pauses local clocks.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const pw = process.env.PLAYWRIGHT_MODULE;
const { chromium, webkit } = await import(pw ? (pw.startsWith('file:') ? pw : pathToFileURL(resolve(pw)).href) : 'playwright');
const useWebkit = process.argv.includes('--webkit');
const engine = useWebkit ? 'webkit' : 'chromium';
const lang = process.env.MIN_SIZE_QA_LANG || 'en';
const modes = (process.env.MIN_SIZE_QA_MODES || 'puzzle,stage,hotseat,tutorial-advanced,weekly').split(',');
const shots = process.env.MIN_SIZE_QA_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const webRoot = fileURLToPath(new URL('../..', import.meta.url));
const server = await createServer({ root: webRoot, mode: 'staging', logLevel: 'error',
  ...(process.env.QA_VITE_CACHE ? { cacheDir: process.env.QA_VITE_CACHE } : {}),
  server: { host: '127.0.0.1', port: Number(process.env.MIN_SIZE_QA_PORT || 0), hmr: false },
  plugins: [{ name: 'min-size-notice-observation', enforce: 'pre', transform(code, id) {
    if (id.replaceAll('\\', '/').endsWith('/src/poki-sdk.ts')) {
      // A recording portal SDK, so the real gameplay boundary bookkeeping runs and is traced.
      const marker = 'let sdk: PokiSdk | null = null;';
      assert.ok(code.includes(marker), 'Portal SDK observation marker changed');
      return code.replace(marker, `const gameplayTrace: string[] = ((window as any).__gameplayTrace = []);
let sdk: PokiSdk | null = { init: async () => {}, gameLoadingFinished() {}, gameplayStart() { gameplayTrace.push("start"); },
  gameplayStop() { gameplayTrace.push("stop"); }, commercialBreak: async () => {} };`) + `
for (const method of ["enter", "leave"] as const) {
  const original = gameplay[method] as (reason: string, version?: number) => unknown;
  (gameplay as any)[method] = (reason: string, version?: number) => { gameplayTrace.push(method + ":" + reason); return original(reason, version); };
}`;
    }
    if (!id.replaceAll('\\', '/').endsWith('/src/main.ts')) return;
    // Read-only game state and the mode launcher in this test server.
    const marker = 'setMainMenuReady(menuRuntime, true);';
    assert.ok(code.includes(marker), 'Main menu observation marker changed');
    return code.replace(marker, `window.__minSizeQA = {
  start: async (mode, stage) => { await startModeAction(mode, stage); hideMainMenuAfterModeStart(menuRuntime); },
  ready: () => turnRuntime.phase === "ready" && !inputRuntime.cameraTransition && !inputRuntime.policy.isInputBlocked(),
  selected: () => aimRuntime.selectedPieceId,
  heldKeys: () => [...inputRuntime.heldCameraKeys],
  azimuth: () => Math.atan2(sceneRuntime.camera.position.x - sceneRuntime.controls.target.x, sceneRuntime.camera.position.z - sceneRuntime.controls.target.z),
  // The same ending as the last piece leaving the board in a local match.
  finish: () => { turnRuntime.cameraRotation = null; turnRuntime.phase = "match-over"; turnRuntime.onMatchOver?.("white"); },
  pieces: () => {
    const rect = sceneRuntime.renderer.domElement.getBoundingClientRect();
    return [...physicsRuntime.pieces].filter(([, body]) => body.instance.side === turnRuntime.currentSide).map(([id]) => {
      const mesh = sceneRuntime.pieceMeshes.get(id);
      if (!mesh?.visible) return null;
      mesh.geometry.computeBoundingBox();
      const q = mesh.geometry.boundingBox.getCenter(mesh.position.clone()).applyMatrix4(mesh.matrixWorld).project(sceneRuntime.camera);
      return { id, x: rect.left + (q.x + 1) * rect.width / 2, y: rect.top + (1 - q.y) * rect.height / 2 };
    }).filter((p) => p && p.x > 4 && p.y > 4 && p.x < innerWidth - 4 && p.y < innerHeight - 4);
  },
};
${marker}`);
  } }],
});
await server.listen();
const port = server.httpServer.address().port;
const browser = await (useWebkit ? webkit : chromium).launch({ headless: true, ...(useWebkit ? {} : { channel: process.env.QA_BROWSER_CHANNEL ?? 'msedge' }) });
const failures = [];
const evidence = [];
const LARGE = { width: 1280, height: 720 };

const openLobby = async () => {
  const context = await browser.newContext({ viewport: LARGE, hasTouch: true, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await context.route('**/*', (r) => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await context.routeWebSocket('**/*', (s) => s.close());
  await context.addInitScript((l) => {
    localStorage.setItem('app_language', l);
    localStorage.setItem('ca_logged_in_user', 'true');
    localStorage.setItem('ca_local_nickname', 'Player');
  }, lang);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (error) => failures.push(`${engine} page error: ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/`, { timeout: 180000 });
  await page.locator('.main-menu-panel.lobby-fit').waitFor({ timeout: 90000 });
  return { context, page };
};
const noticeState = (page) => page.evaluate(() => {
  const notice = document.querySelector('.min-size-notice');
  return { shown: !!notice && !notice.hidden && notice.getClientRects().length > 0, layout: notice?.dataset.layout ?? null };
});
// The notice must follow the viewport within a few frames, without a reload.
const resizeExpect = async (page, width, height, shown) => {
  await page.setViewportSize({ width, height });
  try {
    await page.waitForFunction((s) => { const n = document.querySelector('.min-size-notice'); return !!n && !n.hidden === s; }, shown, { timeout: 1500 });
  } catch {
    throw new Error(`${width}x${height}: notice ${shown ? 'missing' : 'still shown'}`);
  }
};
const timerSeconds = (page) => page.evaluate(() => {
  const t = document.querySelector('.turn-hud-timer-text');
  return t && t.getClientRects().length ? Number.parseInt(t.textContent, 10) : null;
});
const tap = (page, selector) => page.locator(selector).filter({ visible: true }).first().tap();
const drainTrace = (page) => page.evaluate(() => window.__gameplayTrace.splice(0));
const NOTICE_STOP = ['leave:min-size-open', 'stop'];
const NOTICE_RESUME = ['enter:min-size-resume', 'start'];

try {
  for (const mode of modes) {
    const id = `${engine} ${lang} ${mode}`;
    const { context, page } = await openLobby();
    try {
      const limits = await page.evaluate(() => import('/src/min-size-notice.ts').then((m) => ({ widths: m.MIN_GAMEPLAY_WIDTH, height: m.MIN_GAMEPLAY_HEIGHT })));
      if (mode === 'puzzle') {
        await tap(page, '#menu-puzzle-btn');
        await tap(page, '[data-puzzle-id="P02"]');
        await tap(page, '[data-action=start]');
        await page.locator('.puzzle-ui-playing').waitFor();
      } else if (mode === 'stage') {
        // Stages 1-4 are untimed openings; stage 5 runs the turn clock.
        await page.evaluate(() => window.__minSizeQA.start('stage', 5));
      } else if (mode === 'hotseat') {
        await tap(page, '[data-game-mode="hotseat"]');
        await tap(page, '[data-map-id="classic"]');
        await tap(page, '[data-map-action="start"]');
      } else if (mode === 'tutorial-advanced') {
        await tap(page, '#menu-tutorial-btn');
        await tap(page, '[data-tutorial-type="advanced"]');
      } else if (mode === 'weekly') {
        await tap(page, '[data-open-weekly-challenge]');
        await tap(page, '[data-weekly-action="practice"]');
      }
      await page.waitForFunction(() => window.__minSizeQA.ready(), null, { timeout: 30000 });
      // Classic aim selects on drag; billiards selects on a tap, so taps below are real selection attempts.
      if (await page.locator('[data-mode=billiards][aria-pressed=false]').filter({ visible: true }).count()) {
        await tap(page, '[data-mode=billiards]');
        await page.waitForFunction(() => window.__minSizeQA.ready(), null, { timeout: 5000 });
      }
      const minWidth = limits.widths[mode];
      const minHeight = limits.height;
      assert.ok(minWidth > minHeight, `${mode} has no landscape minimum`);
      await page.evaluate(() => { window.__minSizeNoReload = true; });

      // Local clock: it runs while visible and must not run while the notice covers the board.
      const before = await timerSeconds(page);
      if (before !== null) {
        await page.waitForTimeout(2500);
        const running = await timerSeconds(page);
        assert.ok(before - running >= 2, `turn clock not running before the notice (${before}s -> ${running}s)`);
        await resizeExpect(page, minWidth - 1, minHeight, true);
        await page.waitForTimeout(3000);
        await resizeExpect(page, LARGE.width, LARGE.height, false);
        await page.waitForFunction(() => window.__minSizeQA.ready(), null, { timeout: 5000 });
        const after = await timerSeconds(page);
        assert.ok(running - after <= 1, `turn clock ran under the notice (${running}s -> ${after}s)`);
        evidence.push(`${id}: clock ${before}s, after 2.5s visible ${running}s, after 3s covered ${after}s`);
      } else evidence.push(`${id}: no turn clock shown at start`);

      // The notice reports one portal gameplay stop and, when it closes, one resume.
      await drainTrace(page);
      await resizeExpect(page, minWidth - 1, minHeight, true);
      assert.deepEqual(await drainTrace(page), NOTICE_STOP, 'notice gameplay stop');
      await resizeExpect(page, LARGE.width, LARGE.height, false);
      assert.deepEqual(await drainTrace(page), NOTICE_RESUME, 'notice gameplay resume');
      // A pause or confirmation already stopped gameplay: no notice, no second stop, and no resume on resize.
      if (await page.locator('.return-menu-button').filter({ visible: true }).count()) {
        await tap(page, '.return-menu-button');
        await page.locator('.local-pause-overlay:not([hidden]), .menu-confirm-overlay:not([hidden])').first().waitFor();
        const opened = await drainTrace(page);
        assert.equal(opened.length, 2, `menu overlay trace ${opened}`);
        assert.equal(opened[1], 'stop', `menu overlay trace ${opened}`);
        await page.setViewportSize({ width: minWidth - 1, height: minHeight });
        await page.waitForTimeout(400);
        assert.equal((await noticeState(page)).shown, false, 'notice shown over a menu overlay');
        await page.setViewportSize(LARGE);
        await page.waitForTimeout(400);
        assert.deepEqual(await drainTrace(page), [], 'resize under a menu overlay reported gameplay');
        await tap(page, '[data-pause-resume], [data-menu-cancel]');
        const resumed = await drainTrace(page);
        assert.ok(resumed.length === 2 && resumed[1] === 'start' && !resumed[0].includes('min-size'), `menu overlay resume trace ${resumed}`);
        evidence.push(`${id}: overlay ${opened[0]} / ${resumed[0]}, resize under it reported nothing`);
        await page.waitForFunction(() => window.__minSizeQA.ready(), null, { timeout: 5000 });
      }

      // A camera key released while the notice swallows keyup must not stay held after it closes.
      await page.keyboard.down('KeyA');
      await page.waitForFunction(() => window.__minSizeQA.heldKeys().includes('KeyA'), null, { timeout: 2000 });
      await resizeExpect(page, minWidth - 1, minHeight, true);
      await page.keyboard.up('KeyA');
      await resizeExpect(page, LARGE.width, LARGE.height, false);
      await page.waitForFunction(() => window.__minSizeQA.ready(), null, { timeout: 5000 });
      const azimuthStart = await page.evaluate(() => window.__minSizeQA.azimuth());
      await page.waitForTimeout(500);
      const azimuthEnd = await page.evaluate(() => window.__minSizeQA.azimuth());
      assert.deepEqual(await page.evaluate(() => window.__minSizeQA.heldKeys()), [], 'camera key still held after the notice');
      assert.ok(Math.abs(azimuthEnd - azimuthStart) < 1e-3, `camera kept rotating after the notice (${azimuthStart} -> ${azimuthEnd} rad)`);

      await drainTrace(page);
      await resizeExpect(page, minWidth - 1, minHeight, true);
      assert.equal((await noticeState(page)).layout, mode);
      if (shots) await page.screenshot({ path: resolve(shots, `${engine}-${lang}-${mode}-${minWidth - 1}x${minHeight}.png`) });
      // Puzzles may open with their piece already selected; taps must not change the selection.
      const selectedBefore = await page.evaluate(() => window.__minSizeQA.selected());
      const blocked = (await page.evaluate(() => window.__minSizeQA.pieces())).filter((piece) => piece.id !== selectedBefore);
      assert.ok(blocked.length, 'no piece under the notice to tap');
      evidence.push(`${id}: selection before blocked taps ${selectedBefore}`);
      for (const piece of blocked.slice(0, 3)) {
        const top = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.min-size-notice'), piece);
        assert.ok(top, `element above piece ${piece.id} is not the notice`);
        await page.touchscreen.tap(piece.x, piece.y);
        await page.mouse.click(piece.x, piece.y);
      }
      await page.waitForTimeout(250);
      assert.equal(await page.evaluate(() => window.__minSizeQA.selected()), selectedBefore, 'tap behind the notice changed the selection');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => !!document.activeElement?.closest('.min-size-notice') && document.getElementById('app').inert), 'focus left the notice');
      // A language change while the notice is shown updates its copy.
      const other = lang === 'ko' ? 'ja' : 'ko';
      const relocalized = await page.evaluate(async (l) => {
        const { I18nManager, LOCALES } = await import('/src/i18n.ts');
        I18nManager.setLanguage(l);
        const notice = document.querySelector('.min-size-notice');
        return { lang: notice.lang, text: notice.textContent, expected: LOCALES[l].ingame.min_size_title + LOCALES[l].ingame.min_size_desc };
      }, other);
      assert.deepEqual([relocalized.lang, relocalized.text], [other, relocalized.expected], 'notice kept the old language');
      await page.evaluate(async (l) => (await import('/src/i18n.ts')).I18nManager.setLanguage(l), lang);
      await resizeExpect(page, minWidth, minHeight, false);
      await resizeExpect(page, minWidth - 1, minHeight, true);
      // Rotating the same device to portrait gives a supported layout.
      await resizeExpect(page, minHeight, minWidth - 1, false);
      await resizeExpect(page, 360, 320, minWidth > 360);
      if (shots && minWidth > 360) await page.screenshot({ path: resolve(shots, `${engine}-${lang}-${mode}-360x320.png`) });
      await resizeExpect(page, 480, 320, minWidth > 480);
      if (shots && minWidth > 480) await page.screenshot({ path: resolve(shots, `${engine}-${lang}-${mode}-480x320.png`) });
      await resizeExpect(page, LARGE.width, minHeight - 1, true);
      await resizeExpect(page, LARGE.width, minHeight, false);
      await resizeExpect(page, LARGE.width, LARGE.height, false);
      assert.ok(await page.evaluate(() => window.__minSizeNoReload === true && !document.getElementById('app').inert), 'page reloaded or stayed inert');
      const toggles = await drainTrace(page);
      const cycles = toggles.length / 4;
      assert.ok(cycles >= 3 && toggles.every((entry, i) => entry === [...NOTICE_STOP, ...NOTICE_RESUME][i % 4]), `toggle trace ${toggles}`);
      evidence.push(`${id}: ${cycles} notice show/hide cycles, each one stop and one resume`);
      await page.waitForFunction(() => window.__minSizeQA.ready(), null, { timeout: 5000 });
      // Once the notice is gone a piece tap selects again, so the blocked taps above were real taps.
      let control = null;
      for (const piece of await page.evaluate(() => window.__minSizeQA.pieces())) {
        if (!await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', piece)) continue;
        await page.touchscreen.tap(piece.x, piece.y);
        await page.waitForTimeout(250);
        if (await page.evaluate(() => window.__minSizeQA.selected()) === piece.id) { control = piece; break; }
      }
      assert.ok(control, 'no piece selectable after the notice closed');
      if (mode === 'hotseat') {
        // A finished match is not gameplay: its result screen stays usable at any size.
        await page.evaluate(() => window.__minSizeQA.finish());
        const result = page.locator('.match-result-overlay:not([hidden])');
        await result.waitFor();
        await page.setViewportSize({ width: minWidth - 1, height: minHeight });
        await page.waitForTimeout(400);
        assert.equal((await noticeState(page)).shown, false, 'notice covers the match result');
        const button = result.locator('button').filter({ visible: true }).first();
        const box = await button.boundingBox();
        assert.ok(box && await page.evaluate(({ x, y }) => !document.getElementById('app').inert &&
          !!document.elementFromPoint(x, y)?.closest('.match-result-overlay'), { x: box.x + box.width / 2, y: box.y + box.height / 2 }),
          'match result button unreachable below the minimum size');
        evidence.push(`${id}: finished match result usable at ${minWidth - 1}x${minHeight}`);
      }
      console.log(`PASS ${id} (minimum ${minWidth}x${minHeight})`);
    } catch (error) {
      failures.push(`${id}: ${error.message.split('\n')[0]}`);
      if (shots) await page.screenshot({ path: resolve(shots, `${engine}-${lang}-${mode}-failure.png`) }).catch(() => {});
    } finally {
      await context.close();
    }
  }
  const { context, page } = await openLobby();
  try {
    await page.setViewportSize({ width: 360, height: 320 });
    await page.waitForTimeout(500);
    assert.equal((await noticeState(page)).shown, false, 'notice shown in the lobby');
    console.log(`PASS ${engine} ${lang} lobby 360x320 without notice`);
    // The notice shows in landscape and portrait alike, so no locale may name a single orientation.
    const copy = await page.evaluate(() => import('/src/i18n.ts').then((m) => Object.entries(m.LOCALES).map(([l, t]) => [l, t.ingame.min_size_desc])));
    assert.equal(copy.length, 9, 'locale count');
    const directional = /landscape|portrait|가로|세로|横|縦|竖|quer|hochkant|paysage|horizontal|vertical|apaisad|paisagem|retrato|альбом|горизонт|вертикал|книжн/i;
    const wrong = copy.filter(([, text]) => !text || directional.test(text));
    assert.deepEqual(wrong, [], 'notice copy names one orientation');
    console.log(`PASS ${engine} notice copy without orientation in ${copy.length} locales`);
  } catch (error) {
    failures.push(`${engine} lobby: ${error.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
for (const line of evidence) console.log(line);
assert.deepEqual(failures, [], `Minimum screen size notice checks failed:\n${failures.join('\n')}`);
console.log('PASS minimum screen size notice browser checks');
