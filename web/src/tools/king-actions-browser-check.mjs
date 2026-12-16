import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const output = process.env.QA_OUTPUT ?? await mkdtemp(join(tmpdir(), "king-actions-"));
await mkdir(output, { recursive: true });
const server = await createServer({
  root: fileURLToPath(new URL("../..", import.meta.url)),
  mode: "staging",
  cacheDir: join(output, "vite-cache"),
  logLevel: "error",
  server: { host: "127.0.0.1", port: Number(process.env.QA_PORT ?? 0), strictPort: true, hmr: false },
  plugins: [{
    name: "king-actions-observation",
    enforce: "pre",
    transform(code, id) {
      if (!id.replaceAll("\\", "/").endsWith("/src/main.ts")) return;
      const marker = "setMainMenuReady(menuRuntime, true);";
      assert.equal(code.split(marker).length, 2, "Gameplay observation anchor changed");
      return code.replace(marker, `window.__kingQA = {
        sceneRuntime, physicsRuntime, inputRuntime, aimRuntime, aimParametersRuntime, turnRuntime,
        get mode() { return gameModeRuntime.mode; }
      };${marker}`);
    },
  }],
});
let browser;
const results = [];
const errors = [];
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
  for (const mode of ["classic", "billiards"]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true, serviceWorkers: "block" });
    try {
      await context.addInitScript(() => {
        localStorage.setItem("app_language", "en");
        localStorage.setItem("ca_logged_in_user", "true");
        localStorage.setItem("ca_local_nickname", "Player");
        localStorage.setItem("has_completed_tutorial", "skipped");
        localStorage.setItem("ca_guest_meta_v1", JSON.stringify({ has_completed_tutorial: "skipped" }));
      });
      await context.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
      await context.routeWebSocket("**/*", socket => socket.close());
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on("pageerror", error => errors.push(error.message));
      const ready = () => page.waitForFunction(() => {
        const q = window.__kingQA;
        return q.turnRuntime.phase === "match-over" || q.turnRuntime.phase === "promotion"
          || q.turnRuntime.phase === "ready" && !q.inputRuntime.cameraTransition
            && [...q.physicsRuntime.pieces.values()].some(b => b.instance.side === q.turnRuntime.currentSide && b.body.isSleeping());
      });
      const check = async (name, run) => {
        try { results.push({ name, status: "PASS", evidence: await run() }); }
        catch (error) {
          results.push({ name, status: "FAIL", error: error.stack });
          await page.screenshot({ path: join(output, `${name}-failure.png`) });
        }
      };
      const piecePoint = ids => page.evaluate(ids => {
        const q = window.__kingQA, r = q.sceneRuntime.renderer.domElement.getBoundingClientRect();
        const meshes = [...q.sceneRuntime.pieceMeshes.values()].filter(mesh => mesh.visible);
        for (const id of ids) {
          const mesh = q.sceneRuntime.pieceMeshes.get(id);
          if (!mesh || !q.inputRuntime.policy.canSelectPiece(id) || !q.physicsRuntime.pieces.get(id).body.isSleeping()) continue;
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          const v = mesh.geometry.boundingBox.getCenter(mesh.position.clone()).applyMatrix4(mesh.matrixWorld).project(q.sceneRuntime.camera);
          const x = Math.round(r.x + (v.x + 1) * r.width / 2), y = Math.round(r.y + (1 - v.y) * r.height / 2);
          q.inputRuntime.raycaster.setFromCamera(q.inputRuntime.pointerNdc.clone().set((x - r.x) * 2 / r.width - 1, 1 - (y - r.y) * 2 / r.height), q.sceneRuntime.camera);
          if (q.inputRuntime.raycaster.intersectObjects(meshes, false)[0]?.object === mesh
            && document.elementFromPoint(x, y) === q.sceneRuntime.renderer.domElement) return { id, x, y };
        }
        return null;
      }, ids);
      const tapPiece = async id => {
        await ready();
        const point = await piecePoint([id]);
        assert.ok(point, `${id}: piece must be reachable through the canvas`);
        await page.touchscreen.tap(point.x, point.y);
        await ready();
      };
      const shot = async () => {
        await ready();
        const before = await page.evaluate(() => {
          const q = window.__kingQA;
          const own = [...q.physicsRuntime.pieces.values()].filter(b => b.instance.side === q.turnRuntime.currentSide);
          return { side: q.turnRuntime.currentSide, turn: q.turnRuntime.turnNumber,
            ids: [...own.filter(b => b.instance.type === "Pawn"), ...own.filter(b => b.instance.type !== "Pawn")].map(b => b.instance.id) };
        });
        const point = await piecePoint(before.ids);
        assert.ok(point, "A current-side piece must be reachable");
        let start = point;
        if (mode === "billiards") {
          if (await page.evaluate(() => window.__kingQA.aimRuntime.selectedPieceId) !== point.id) await tapPiece(point.id);
          assert.equal(await page.evaluate(() => window.__kingQA.aimRuntime.selectedPieceId), point.id, "Billiards shot selects its piece");
          start = await page.evaluate(() => {
            const q = window.__kingQA, r = q.sceneRuntime.renderer.domElement.getBoundingClientRect();
            const v = q.aimParametersRuntime.redDot.getWorldPosition(q.sceneRuntime.camera.position.clone()).project(q.sceneRuntime.camera);
            return { x: r.x + (v.x + 1) * r.width / 2, y: r.y + (1 - v.y) * r.height / 2 };
          });
        }
        const bottom = await page.evaluate(() => window.__kingQA.sceneRuntime.renderer.domElement.getBoundingClientRect().bottom - 10);
        const dy = Math.min(180, bottom - start.y);
        const touch = await context.newCDPSession(page);
        try {
          await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x, y: start.y }] });
          for (let i = 1; i <= 8; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: start.x, y: start.y + dy * i / 8 }] });
          await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        } finally { await touch.detach(); }
        try {
          await page.waitForFunction(before => {
            const q = window.__kingQA;
            return q.turnRuntime.phase !== "ready" || q.turnRuntime.turnNumber !== before.turn || q.turnRuntime.currentSide !== before.side;
          }, before);
        } catch (error) {
          const actual = await page.evaluate(() => {
            const q = window.__kingQA;
            return { phase: q.turnRuntime.phase, selected: q.aimRuntime.selectedPieceId, state: q.inputRuntime.state, reason: q.inputRuntime.failureReason };
          });
          throw new Error(`Shot did not launch: ${JSON.stringify({ before, point, start, dy, actual })}`, { cause: error });
        }
        await ready();
      };
      const presentation = () => page.evaluate(() => {
        const q = window.__kingQA;
        return { mode: q.inputRuntime.mode, selected: q.aimRuntime.selectedPieceId, state: q.inputRuntime.state,
          activeAim: q.aimRuntime.activeAim !== null, strikeDot: q.aimParametersRuntime.redDot.visible,
          strikeHud: q.aimParametersRuntime.root.checkVisibility() };
      });
      const assertPresentation = async (name, kingId) => {
        const actual = await presentation();
        await page.screenshot({ path: join(output, `${name}.png`) });
        assert.deepEqual(actual, { mode, selected: kingId, state: "selected-preview",
          activeAim: mode === "billiards", strikeDot: mode === "billiards", strikeHud: mode === "billiards" },
        `${name}: king actions must preserve the selected input mode's presentation`);
        return actual;
      };
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
      await page.locator(".main-menu-panel.lobby-fit").waitFor({ timeout: 60000 });
      await page.locator('[data-game-mode="hotseat"]').click();
      await page.locator('[data-map-id="classic"]').click();
      await page.locator('[data-map-action="start"]').click();
      await ready();
      await page.locator(`[data-mode="${mode}"]`).click();
      await ready();
      await check(`${mode}-swap-presentation`, async () => {
        await tapPiece("white-king-e1");
        const target = await page.evaluate(() => {
          const p = window.__kingQA.physicsRuntime.pieces.get("white-pawn-c2").body.translation();
          return { x: p.x, z: p.z };
        });
        await page.locator('[data-action="swap"]').click();
        await tapPiece("white-pawn-c2");
        const actual = await page.evaluate(() => {
          const q = window.__kingQA, p = q.physicsRuntime.pieces.get("white-king-e1").body.translation();
          return { used: q.turnRuntime.kingSwapUsed.white, x: p.x, z: p.z };
        });
        assert.equal(actual.used, true, "Real swap consumes the special action");
        assert.ok(Math.hypot(actual.x - target.x, actual.z - target.z) < .01, "Real swap moves the king to c2");
        return assertPresentation(`${mode}-swap`, "white-king-e1");
      });
      await shot();
      await check(`${mode}-defend-presentation`, async () => {
        assert.equal(await page.evaluate(() => window.__kingQA.turnRuntime.currentSide), "black");
        await tapPiece("black-king-e8");
        await page.locator('[data-action="defend"]').click();
        await ready();
        assert.equal(await page.evaluate(() => window.__kingQA.turnRuntime.kingDefenseActive.black), true, "Real defense fixes the king in place");
        return assertPresentation(`${mode}-defend`, "black-king-e8");
      });
      await check(`${mode}-hotseat-result-lobby`, async () => {
        for (let turns = 0; turns < 40; turns++) {
          await ready();
          while (await page.evaluate(() => window.__kingQA.turnRuntime.phase === "promotion")) {
            const id = await page.evaluate(() => window.__kingQA.turnRuntime.promotionQueue[0]);
            await page.locator('[data-piece-type="Queen"]').click();
            await page.waitForFunction(id => window.__kingQA.turnRuntime.promotionQueue[0] !== id, id);
          }
          if (await page.evaluate(() => window.__kingQA.turnRuntime.phase === "match-over")) break;
          await shot();
        }
        assert.equal(await page.evaluate(() => window.__kingQA.turnRuntime.phase), "match-over", "Real shots must finish the local match");
        assert.equal(await page.locator("[data-match-menu]").isVisible(), true, "Real local result offers a menu action");
        await page.screenshot({ path: join(output, `${mode}-result.png`) });
        await page.locator("[data-match-menu]").click();
        await page.locator(".main-menu-panel.lobby-fit").waitFor();
        await page.locator('[aria-labelledby="match-result-title"]').waitFor({ state: "hidden" });
        assert.equal(await page.evaluate(() => window.__kingQA.inputRuntime.policy.isInputBlocked()), true, "Lobby blocks board input");
        await page.screenshot({ path: join(output, `${mode}-lobby.png`) });
        return { resultReachedByShots: true, lobbyVisible: true, resultClosed: true };
      });
    } finally { await context.close(); }
  }
  assert.deepEqual(errors, [], "Unexpected browser errors");
} finally {
  await browser?.close();
  await server.close();
  await writeFile(join(output, "results.json"), JSON.stringify({ results, errors }, null, 2));
}
console.log(JSON.stringify({ results, errors, output }, null, 2));
if (results.some(result => result.status === "FAIL")) process.exitCode = 1;
