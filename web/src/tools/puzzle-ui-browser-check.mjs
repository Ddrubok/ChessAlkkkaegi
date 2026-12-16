import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const output = process.env.QA_OUTPUT ?? await mkdtemp(join(tmpdir(), "puzzle-ui-"));
await mkdir(output, { recursive: true });
const server = await createServer({
  root: fileURLToPath(new URL("../..", import.meta.url)),
  mode: "staging",
  cacheDir: join(output, "vite-cache"),
  logLevel: "error",
  server: { host: "127.0.0.1", port: Number(process.env.QA_PORT ?? 0), strictPort: true, hmr: false },
  plugins: [{
    name: "puzzle-ui-observation",
    enforce: "pre",
    transform(code, id) {
      if (!id.replaceAll("\\", "/").endsWith("/src/main.ts")) return;
      const marker = "setMainMenuReady(menuRuntime, true);";
      assert.equal(code.split(marker).length, 2, "Puzzle observation anchor changed");
      return code.replace(marker, `window.__puzzleQA = {
        sceneRuntime, physicsRuntime, inputRuntime, turnRuntime, aimRuntime,
        get puzzle() { return activePuzzle; }
      };
      {
        const qa = window.__puzzleQA;
        let afterRender = sceneRuntime.scene.onAfterRender;
        let collecting = false, rectReads = 0;
        const rect = Element.prototype.getBoundingClientRect;
        Element.prototype.getBoundingClientRect = function(...args) {
          if (collecting) rectReads++;
          return rect.apply(this, args);
        };
        qa.markerSamples = null;
        Object.defineProperty(sceneRuntime.scene, "onAfterRender", {
          get: () => afterRender,
          set: callback => {
            afterRender = function(...args) {
              if (!qa.markerSamples) return callback.apply(this, args);
              const layer = document.querySelector("[data-markers]");
              const previous = layer ? [...layer.children] : [];
              rectReads = 0; collecting = true;
              const start = performance.now();
              try { return callback.apply(this, args); }
              finally {
                const duration = performance.now() - start;
                collecting = false;
                qa.markerSamples.push({ duration, rectReads,
                  replaced: previous.some((node, index) => layer.children[index] !== node) });
              }
            };
          },
        });
      }${marker}`);
    },
  }],
});
let browser;
const results = [];
const errors = [];
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
  const openGame = async (language, contextOptions = {}) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block", ...contextOptions });
    await context.addInitScript(language => {
      localStorage.setItem("app_language", language);
      localStorage.setItem("ca_logged_in_user", "true");
      localStorage.setItem("ca_local_nickname", "Player");
    }, language);
    await context.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
    await context.routeWebSocket("**/*", socket => socket.close());
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
    await page.locator(".main-menu-panel.lobby-fit").waitFor({ timeout: 60000 });
    return { context, page };
  };
  let { context, page } = await openGame("en");
  const settle = () => page.evaluate(async () => {
    await Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const check = async (name, run) => {
    try { results.push({ name, status: "PASS", evidence: await run() }); }
    catch (error) {
      results.push({ name, status: "FAIL", error: error.message });
      await page.screenshot({ path: join(output, `${name}-failure.png`) });
    }
  };

  await check("puzzle-dialog-keyboard", async () => {
    const evidence = [];
    for (const language of ["ko", "en", "ja", "zh-CN", "de", "fr", "es", "ru", "pt-BR"]) {
      await page.evaluate(async language => (await import("/src/i18n.ts")).I18nManager.setLanguage(language), language);
      await page.locator("#menu-puzzle-btn").click();
      await settle();
      assert.equal(await page.evaluate(() => !!document.activeElement.closest(".puzzle-ui-overlay")), true, `${language}: opening the list must move focus inside`);
      for (const screen of ["library", "briefing"]) {
        if (screen === "briefing") await page.locator('[data-puzzle-id="P02"]').click();
        for (const key of ["Tab", "Shift+Tab"]) {
          for (let i = 0; i < 20; i++) {
            await page.keyboard.press(key);
            assert.equal(await page.evaluate(() => !!document.activeElement.closest(".puzzle-ui-overlay")), true, `${language}/${screen}/${key} ${i + 1}: focus escaped`);
          }
        }
      }
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".puzzle-ui-overlay").getAttribute("data-screen"), "library", `${language}: Escape must dismiss briefing first`);
      assert.equal(await page.locator('[data-puzzle-id="P02"]').evaluate(element => element === document.activeElement), true, `${language}: briefing must return focus to selected puzzle`);
      await page.screenshot({ path: join(output, `${language}-library-after-escape.png`) });
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".puzzle-ui-overlay").isVisible(), false, `${language}: second Escape must close list`);
      assert.equal(await page.locator("#menu-puzzle-btn").evaluate(element => element === document.activeElement), true, `${language}: list must restore its opener`);
      await page.locator("#menu-puzzle-btn").click();
      await page.locator('[data-puzzle-id="P02"]').click();
      await page.locator('[data-action="library"]').click();
      assert.equal(await page.locator('[data-puzzle-id="P02"]').evaluate(element => element === document.activeElement), true, `${language}: Back must restore puzzle focus`);
      await page.locator('[data-action="exit"]').click();
      assert.equal(await page.locator("#menu-puzzle-btn").evaluate(element => element === document.activeElement), true, `${language}: Close must restore opener`);
      evidence.push({ language, forwardTabs: 40, reverseTabs: 40, escapeLayers: 2, buttonFocusReturn: true });
    }
    return evidence;
  });

  await check("puzzle-marker-centres", async () => {
    await page.evaluate(() => document.querySelector('.puzzle-ui-overlay:not([hidden]) [data-action="exit"]')?.click());
    if (await page.locator('.puzzle-ui-overlay[data-screen="briefing"]').isVisible()) await page.locator('[data-action="library"]').click();
    if (!await page.locator(".puzzle-ui-overlay").isVisible()) await page.locator("#menu-puzzle-btn").click();
    await page.locator('[data-puzzle-id="P02"]').click();
    await page.locator('[data-action="start"]').click();
    await page.locator('.puzzle-ui-overlay[data-screen="playing"]').waitFor();
    await page.waitForFunction(() => window.__puzzleQA.turnRuntime.phase === "ready" && !window.__puzzleQA.inputRuntime.cameraTransition);
    const evidence = [];
    const measure = async name => {
      await settle();
      const offsets = await page.evaluate(() => {
        const q = window.__puzzleQA;
        const canvas = q.sceneRuntime.renderer.domElement.getBoundingClientRect();
        const pieces = q.puzzle.pieces.filter(piece => piece.protected || q.puzzle.required.requiredFallIds.includes(piece.id));
        return [...document.querySelectorAll(".puzzle-ui-marker")].map((element, index) => {
          const piece = pieces[index], mesh = q.sceneRuntime.pieceMeshes.get(piece.id);
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          const center = mesh.geometry.boundingBox.getCenter(mesh.position.clone()).applyMatrix4(mesh.matrixWorld).project(q.sceneRuntime.camera);
          const expected = { x: canvas.left + (center.x + 1) * canvas.width / 2, y: canvas.top + (1 - center.y) * canvas.height / 2 };
          const rect = element.getBoundingClientRect();
          const actual = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          return { id: piece.id, expected, actual, dx: actual.x - expected.x, dy: actual.y - expected.y };
        });
      });
      await page.screenshot({ path: join(output, `${name}.png`) });
      evidence.push({ name, offsets });
      assert.equal(offsets.length, 2, `${name}: protect and target markers must both render`);
      for (const offset of offsets) assert.ok(Math.hypot(offset.dx, offset.dy) <= 2, `${name}/${offset.id}: marker centre offset ${JSON.stringify(offset)}`);
    };
    for (const [width, height] of [[390, 844], [1280, 720], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await measure(`P02-markers-${width}x${height}`);
    }
    const before = await page.evaluate(() => window.__puzzleQA.sceneRuntime.camera.position.toArray());
    await page.locator('[data-mode="classic"]').click();
    await page.waitForFunction(() => !window.__puzzleQA.inputRuntime.cameraTransition);
    await measure("P02-markers-camera-restored");
    const after = await page.evaluate(() => window.__puzzleQA.sceneRuntime.camera.position.toArray());
    assert.notDeepEqual(after, before, "Input mode camera movement must actually occur");
    {
      await page.setViewportSize({ width: 1280, height: 800 });
      await settle();
      await page.evaluate(() => { window.__puzzleQA.markerSamples = []; });
      await page.waitForFunction(() => window.__puzzleQA.markerSamples.length >= 30);
      const samples = await page.evaluate(() => {
        const samples = window.__puzzleQA.markerSamples.slice(0, 30);
        window.__puzzleQA.markerSamples = null;
        return samples;
      });
      const times = samples.map(sample => sample.duration).sort((a, b) => a - b);
      const stationaryWork = {
        replacedFrames: samples.filter(sample => sample.replaced).length,
        rectReads: samples.reduce((sum, sample) => sum + sample.rectReads, 0),
      };
      evidence.push({ name: "stationary-1280x800-profile", frames: samples.length,
        medianMs: times[15], p95Ms: times[28], ...stationaryWork, samples });
      assert.deepEqual(stationaryWork, { replacedFrames: 0, rectReads: 0 },
        "Stationary P02 frames must preserve marker elements without layout reads");
    }
    return evidence;
  });

  await check("puzzle-topmost-dialog", async () => {
    const evidence = [];
    for (const language of ["de", "en"]) {
      await context.close();
      ({ context, page } = await openGame(language));
      await page.locator("#menu-puzzle-btn").click();
      await page.locator('[data-puzzle-id="P02"]').click();
      await page.locator('[data-action="start"]').click();
      await page.waitForFunction(() => window.__puzzleQA.turnRuntime.phase === "ready" && !window.__puzzleQA.inputRuntime.cameraTransition);
      await page.locator('[data-mode="classic"]').click();
      await page.waitForFunction(() => !window.__puzzleQA.inputRuntime.cameraTransition);
      const plan = await page.evaluate(() => {
        const q = window.__puzzleQA, mesh = q.sceneRuntime.pieceMeshes.get("p02-protected-pawn");
        const canvas = q.sceneRuntime.renderer.domElement.getBoundingClientRect(), camera = q.sceneRuntime.camera;
        const center = mesh.geometry.boundingBox.getCenter(mesh.position.clone()).applyMatrix4(mesh.matrixWorld).project(camera);
        const right = camera.position.clone().setFromMatrixColumn(camera.matrixWorld, 0); right.y = 0; right.normalize();
        const forward = camera.position.clone(); camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
        const direction = camera.position.clone().set(0, 0, 1);
        return { x: canvas.left + (center.x + 1) * canvas.width / 2, y: canvas.top + (1 - center.y) * canvas.height / 2,
          dx: -direction.dot(right) * 36, dy: direction.dot(forward) * 36 };
      });
      const cdp = await context.newCDPSession(page);
      try {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: plan.x, y: plan.y }] });
        for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove",
          touchPoints: [{ x: plan.x + plan.dx * i / 8, y: plan.y + plan.dy * i / 8 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } finally { await cdp.detach(); }
      await page.locator('.puzzle-ui-overlay[data-screen="result"]').waitFor();
      await page.locator("[data-quest-view-all]").click();
      await page.locator(".quest-modal").waitFor();
      await page.keyboard.press("Tab");
      assert.equal(await page.locator("[data-quest-close]").evaluate(element => document.activeElement === element), true,
        `${language}: the quest dialog must receive Tab above puzzle results`);
      for (const key of ["Tab", "Shift+Tab"]) for (let i = 0; i < 10; i++) {
        await page.keyboard.press(key);
        assert.equal(await page.evaluate(() => !!document.activeElement.closest(".quest-modal")), true, `${language}: ${key} escaped Quests`);
      }
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".quest-modal").count(), 0, `${language}: Escape must close Quests`);
      assert.equal(await page.locator(".puzzle-ui-overlay").getAttribute("data-screen"), "result", `${language}: Escape must not dismiss the underlying puzzle result`);
      assert.equal(await page.locator("[data-quest-view-all]").evaluate(element => document.activeElement === element), true,
        `${language}: Quests must restore its result opener`);
      await page.screenshot({ path: join(output, `${language}-result-after-quests-escape.png`) });
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".puzzle-ui-overlay").getAttribute("data-screen"), "library", `${language}: puzzle Escape must resume once Quests closes`);
      evidence.push({ language, forwardTabs: 11, reverseTabs: 10, questEscape: true, puzzleResultPreserved: true });
    }
    return evidence;
  });

  await check("puzzle-piece-info-clear-of-goal", async () => {
    const evidence = [];
    for (const [language, mastery] of [["de"], ["ru"], ["ru", "M03"]]) {
      await context.close();
      ({ context, page } = await openGame(language));
      if (mastery) await page.evaluate(async id => {
        const [{ setTrackedMastery }, { progressStorage }] = await Promise.all([import("/src/mastery.ts"), import("/src/progress-storage.ts")]);
        if (!setTrackedMastery(progressStorage, id)) throw new Error(`Could not track mastery ${id}`);
      }, mastery);
      await page.locator("#menu-puzzle-btn").click();
      await page.locator('[data-puzzle-id="P02"]').click();
      await page.locator('[data-action="start"]').click();
      for (const [width, height] of [[1280, 720], [1024, 768], [740, 360], [390, 844], [320, 568], [568, 320]]) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(() => window.__puzzleQA.turnRuntime.phase === "ready" && !window.__puzzleQA.inputRuntime.cameraTransition);
        await settle();
        const point = await page.evaluate(() => {
          const q = window.__puzzleQA, mesh = q.sceneRuntime.pieceMeshes.get("p02-player-pawn");
          const canvas = q.sceneRuntime.renderer.domElement.getBoundingClientRect();
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          const center = mesh.geometry.boundingBox.getCenter(mesh.position.clone()).applyMatrix4(mesh.matrixWorld).project(q.sceneRuntime.camera);
          return { x: canvas.left + (center.x + 1) * canvas.width / 2, y: canvas.top + (1 - center.y) * canvas.height / 2 };
        });
        await page.touchscreen.tap(point.x, point.y);
        await page.locator(".piece-identity").waitFor();
        await settle();
        const rects = await page.evaluate(() => {
          const box = element => { const r = element.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
          const painted = element => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
          const hud = { goal: ".puzzle-ui-hud-top > div:first-child", stats: ".puzzle-ui-hud-stats", buttons: ".puzzle-ui-hud-bottom", mastery: ".puzzle-ui-mastery-slot .mastery-hud-objective" };
          const info = document.querySelector(".piece-identity");
          return { info: box(info), infoScrolls: info.scrollHeight > info.clientHeight + 1, canvas: box(window.__puzzleQA.sceneRuntime.renderer.domElement),
            hud: Object.fromEntries(Object.entries(hud).map(([key, selector]) => [key, document.querySelector(selector)]).filter(([, element]) => element && painted(element)).map(([key, element]) => [key, box(element)])) };
        });
        const name = `${language}${mastery ? `-${mastery}` : ""}-${width}x${height}`;
        await page.screenshot({ path: join(output, `piece-info-${name}.png`) });
        evidence.push({ name, ...rects });
        const { info, hud, canvas } = rects;
        const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        for (const [part, rect] of Object.entries(hud)) assert.equal(overlaps(info, rect), false, `${name}: selected piece info must not sit under the puzzle ${part} ${JSON.stringify(rects)}`);
        assert.ok(info.top >= 0 && info.left >= 0 && info.bottom <= height && info.right <= width, `${name}: selected piece info must stay on screen ${JSON.stringify(rects)}`);
        assert.equal(rects.infoScrolls, false, `${name}: collapsed piece info must not scroll ${JSON.stringify(rects)}`);
        // Small screens reserve room for the card outside the board: above it in portrait, in the right rail in short landscape.
        if (width <= 780 && height > width) assert.ok(info.bottom <= canvas.top, `${name}: piece info must sit above the board ${JSON.stringify(rects)}`);
        if (height <= 500 && width > height) assert.ok(info.left >= canvas.right, `${name}: piece info must sit beside the board ${JSON.stringify(rects)}`);
        await page.locator('[data-action="strike"]').click();
        await settle();
        const strike = await page.evaluate(() => {
          const panel = document.querySelector(".strike-point-panel").getBoundingClientRect();
          const info = document.querySelector(".piece-identity").getBoundingClientRect();
          const reset = document.querySelector(".strike-point-panel button");
          const r = reset.getBoundingClientRect();
          return { panel: { left: panel.left, top: panel.top, right: panel.right, bottom: panel.bottom },
            info: { left: info.left, top: info.top, right: info.right, bottom: info.bottom },
            resetReachable: reset.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)) };
        });
        await page.screenshot({ path: join(output, `piece-info-strike-${name}.png`) });
        evidence.push({ name: `${name}-strike`, ...strike });
        assert.equal(overlaps(strike.info, strike.panel), false, `${name}: selected piece info must not cover the strike-point panel ${JSON.stringify(strike)}`);
        assert.equal(strike.resetReachable, true, `${name}: a tap on Reset must reach Reset ${JSON.stringify(strike)}`);
        await page.locator('[data-action="launch"]').click();
        await settle();
      }
    }
    return evidence;
  });

  const startPuzzle = async (language, contextOptions) => {
    await context.close();
    ({ context, page } = await openGame(language, contextOptions));
    await page.locator("#menu-puzzle-btn").click();
    await page.locator('[data-puzzle-id="P02"]').click();
    await page.locator('[data-action="start"]').click();
    await page.locator('.puzzle-ui-overlay[data-screen="playing"]').waitFor();
  };
  const ready = async () => {
    await page.waitForFunction(() => window.__puzzleQA.turnRuntime.phase === "ready" && !window.__puzzleQA.inputRuntime.cameraTransition);
    await settle();
  };
  const pieceCenter = id => page.evaluate(id => {
    const q = window.__puzzleQA, mesh = q.sceneRuntime.pieceMeshes.get(id);
    const canvas = q.sceneRuntime.renderer.domElement.getBoundingClientRect();
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const center = mesh.geometry.boundingBox.getCenter(mesh.position.clone()).applyMatrix4(mesh.matrixWorld).project(q.sceneRuntime.camera);
    return { x: canvas.left + (center.x + 1) * canvas.width / 2, y: canvas.top + (1 - center.y) * canvas.height / 2 };
  }, id);
  const panels = () => page.evaluate(() => {
    const shown = element => !!element && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
    return {
      hint: shown(document.querySelector("[data-hud-hint]")),
      objective: shown(document.querySelector("[data-target]")),
      hintButton: document.querySelector('[data-action="hint"]').dataset.hintState,
      expanded: document.querySelector('[data-action="goal"]').getAttribute("aria-expanded"),
      boardBlocked: window.__puzzleQA.inputRuntime.policy.isInputBlocked(),
    };
  });

  await check("puzzle-objective-blocks-board", async () => {
    await startPuzzle("ru");
    await page.setViewportSize({ width: 568, height: 320 });
    await ready();
    await page.locator('[data-mode="classic"]').click();
    await ready();
    await page.locator('[data-action="goal"]').click();
    await settle();
    const board = () => page.evaluate(() => ({ shots: document.querySelector("[data-shots]").textContent,
      phase: window.__puzzleQA.turnRuntime.phase, selected: window.__puzzleQA.aimRuntime.selectedPieceId ?? null }));
    const before = await board();
    const pawn = await pieceCenter("p02-protected-pawn");
    await page.touchscreen.tap(pawn.x, pawn.y);
    await settle();
    const afterTap = await board();
    await page.mouse.move(pawn.x, pawn.y);
    await page.mouse.down();
    await page.mouse.move(pawn.x + 35, pawn.y, { steps: 8 });
    await page.mouse.up();
    await settle();
    const afterDrag = await board();
    await page.screenshot({ path: join(output, "objective-blocks-board-568x320.png") });
    assert.deepEqual({ afterTap, afterDrag }, { afterTap: before, afterDrag: before }, "An open objective must keep taps and drags off the board");
    await page.locator('[data-action="goal"]').click();
    await settle();
    assert.equal((await panels()).boardBlocked, false, "Closing the objective must give the board back");
    return { before, afterTap, afterDrag, pawn };
  });

  await check("puzzle-goal-clear-of-controls", async () => {
    const evidence = [];
    for (const [pointer, contextOptions, sizes] of [
      ["mouse", { hasTouch: false }, [[844, 390], [960, 390], [1024, 390], [1280, 390], [568, 320]]],
      ["touch", {}, [[844, 390], [568, 320], [390, 320], [360, 320]]],
    ]) {
      await startPuzzle("ru", contextOptions);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        await ready();
        const rects = await page.evaluate(() => {
          const box = element => { const r = element.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
          const classic = document.querySelector('[data-mode="classic"]').getBoundingClientRect();
          const hit = document.elementFromPoint((classic.left + classic.right) / 2, (classic.top + classic.bottom) / 2);
          return { goal: box(document.querySelector('[data-action="goal"]')), title: box(document.querySelector(".puzzle-ui-goal")),
            modeToggle: box(document.querySelector(".input-mode-toggle")),
            buttons: [...document.querySelectorAll(".puzzle-ui-hud-bottom button")].map(box),
            classicHit: hit?.closest("[data-mode]")?.dataset.mode ?? hit?.closest("[data-action]")?.dataset.action ?? null };
        });
        const name = `${pointer}-${width}x${height}`;
        await page.screenshot({ path: join(output, `goal-controls-${name}.png`) });
        evidence.push({ name, ...rects });
        const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        assert.equal(rects.classicHit, "classic", `${name}: a click on Classic must reach Classic ${JSON.stringify(rects)}`);
        assert.ok(rects.goal.right - rects.goal.left >= 44 && rects.goal.bottom - rects.goal.top >= 44, `${name}: the goal button needs a full target ${JSON.stringify(rects)}`);
        for (const control of [rects.modeToggle, ...rects.buttons]) for (const part of [rects.goal, rects.title]) {
          assert.equal(overlaps(part, control), false, `${name}: the goal must not overlap the mode toggle or the action buttons ${JSON.stringify(rects)}`);
        }
      }
    }
    return evidence;
  });

  await check("puzzle-one-panel-at-a-time", async () => {
    const evidence = [];
    await startPuzzle("ru");
    for (const [width, height] of [[390, 844], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await ready();
      const steps = [];
      for (const action of ["hint", "goal", "hint", "hint", "hint"]) {
        await page.locator(`[data-action="${action}"]`).click();
        await settle();
        steps.push({ action, ...await panels() });
      }
      await page.screenshot({ path: join(output, `one-panel-${width}x${height}.png`) });
      evidence.push({ name: `${width}x${height}`, steps });
      assert.deepEqual(steps.map(({ action, ...state }) => state), [
        { hint: true, objective: false, hintButton: "level-2", expanded: "false", boardBlocked: true },
        { hint: false, objective: true, hintButton: "closed", expanded: "true", boardBlocked: true },
        { hint: true, objective: false, hintButton: "level-2", expanded: "false", boardBlocked: true },
        { hint: true, objective: false, hintButton: "close", expanded: "false", boardBlocked: true },
        { hint: false, objective: false, hintButton: "closed", expanded: "false", boardBlocked: false },
      ], `${width}x${height}: hint and objective must take turns ${JSON.stringify(steps)}`);
    }
    return evidence;
  });

  await check("puzzle-objective-closes-on-rotation", async () => {
    await startPuzzle("ru");
    await page.setViewportSize({ width: 768, height: 1024 });
    await ready();
    await page.locator('[data-action="goal"]').click();
    await settle();
    const opened = await panels();
    assert.equal(opened.boardBlocked, true, "The compact objective must be open before rotating");
    await page.setViewportSize({ width: 1024, height: 768 });
    await ready();
    const rotated = await page.evaluate(() => ({ goalOpen: document.querySelector(".puzzle-ui-overlay").dataset.goalOpen,
      boardBlocked: window.__puzzleQA.inputRuntime.policy.isInputBlocked() }));
    const pawn = await pieceCenter("p02-player-pawn");
    await page.touchscreen.tap(pawn.x, pawn.y);
    await settle();
    const selected = await page.evaluate(() => window.__puzzleQA.aimRuntime.selectedPieceId ?? null);
    await page.screenshot({ path: join(output, "objective-rotation-1024x768.png") });
    assert.deepEqual({ ...rotated, selected }, { goalOpen: "false", boardBlocked: false, selected: "p02-player-pawn" },
      "Rotating away from the compact layout must not leave the board blocked behind a hidden objective toggle");
    return { opened, rotated, selected };
  });
  assert.deepEqual(errors, [], "Unexpected browser errors");
} finally {
  await browser?.close();
  await server.close();
  await writeFile(join(output, "results.json"), JSON.stringify({ results, errors }, null, 2));
}
console.log(JSON.stringify({ results, errors, output }, null, 2));
if (results.some(result => result.status === "FAIL")) process.exitCode = 1;
