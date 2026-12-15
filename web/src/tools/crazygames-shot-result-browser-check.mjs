// Run from web/ after build:crazygames. PLAYWRIGHT_MODULE points to an installed Playwright index.mjs.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { preview } from "vite";

const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href);
const server = await preview({ configFile: false, build: { outDir: resolve(process.argv[2] ?? "dist-crazygames") },
  preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const [x, release, expected] of [
    [176, 27, "한 수로 상대 말 2개 장외"],
    [176, 28, "한 수로 상대 말 2개 장외"],
    [176, 48, "상대 말 2개 장외 · 내 말 1개 장외"],
    [138, 16, ""],
    [138, 24, ""],
  ]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await page.route("**/*", route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.routeWebSocket("**/*", socket => socket.close());
    await page.addInitScript(() => localStorage.setItem("app_language", "ko"));
    await page.goto(origin);
    await page.locator(".cg-privacy-notice button").tap();
    await page.locator(".tutorial-skip-button").tap();
    const openingTip = page.locator(".feedback-stage-tip");
    await openingTip.waitFor();
    assert.equal(await openingTip.locator("span").innerText(), "왼쪽 폰 하나를 노릴까, 가운데 한 줄로 선 둘을 노릴까?");
    const result = page.locator("[data-shot-result]");
    await page.evaluate(() => {
      const el = document.querySelector("[data-shot-result]");
      window.shotMessages = [];
      new MutationObserver(() => { if (el.textContent) window.shotMessages.push(el.textContent); })
        .observe(el, { childList: true });
    });
    const touch = await page.context().newCDPSession(page);
    assert(await openingTip.evaluate(tip => [...document.querySelectorAll(".match-seat")].every(
      seat => seat.getBoundingClientRect().bottom <= tip.getBoundingClientRect().top)));
    const y = 512;
    const move = dy => touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + dy }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await openingTip.waitFor({ state: "detached", timeout: 2500 });
    await move(20);
    const guide = page.locator(".opening-strength");
    await guide.waitFor({ state: "visible", timeout: 2500 });
    assert.equal(await guide.innerText(), x === 176 ? "추천 38%" : "추천 22%");
    await move(release);
    if (release === 27 || release === 16) {
      await page.waitForFunction(value => document.querySelector(".aim-power").textContent === value,
        x === 176 ? "38%" : "22%", { timeout: 2500 });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForFunction(() => document.querySelector(".turn-hud-side").textContent.includes("상대 턴"));
    await guide.waitFor({ state: "hidden", timeout: 2500 });
    assert.equal(await page.locator('.match-seat[data-side="black"] .seat-score b').textContent(), expected ? "1" : "2");
    if (release === 27 || release === 16) {
      assert.equal(await page.locator('.match-seat[data-side="white"] .seat-score b').textContent(), "3");
    }
    if (expected) {
      assert.equal(await result.innerText(), expected);
      assert.equal(await result.evaluate(el => getComputedStyle(el).pointerEvents), "none");
      await result.waitFor({ state: "hidden", timeout: 4200 });
    }
    assert.deepEqual(await page.evaluate(() => window.shotMessages), expected ? [expected] : []);
    await page.close();
  }
  console.log("PASS: single knockout, clean multi-knockout and trade, opponent turn and expiry");
} finally {
  await browser.close();
  await server.close();
}
