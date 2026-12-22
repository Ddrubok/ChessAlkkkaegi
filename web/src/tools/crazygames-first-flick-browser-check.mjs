// Pass any platform build directory and set PLAYWRIGHT_MODULE to Playwright's index.mjs.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href);
const server = await preview({ configFile: false, build: { outDir: resolve(process.argv[2] ?? 'dist-crazygames') },
  preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'msedge' });
try {
  for (const [width,height] of [[821,462],[907,510],[1077,606],[1216,684],[1280,720]]) {
    const page = await browser.newPage({ viewport: {width,height}, serviceWorkers: 'block',
      reducedMotion: width === 907 ? 'reduce' : 'no-preference' });
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
    await page.routeWebSocket('**/*', socket => socket.close());
    await page.goto(base);
    page.setDefaultTimeout(10000);
    const guide = page.locator('.tutorial-soft-opening');
    const decline = page.locator('#play-consent button[value=no]');
    await decline.or(guide).first().waitFor();
    if (await decline.isVisible()) await decline.click();
    await guide.waitFor();
    const shot = (from = guide) => from.evaluate(svg => {
      const center = svg.querySelector('circle'), path = svg.querySelector('path');
      const end = Number(path.getAttribute('d').match(/V ([\d.]+)/)[1]);
      return { x: center.cx.baseVal.value, y: center.cy.baseVal.value, end,
        pull: parseFloat(svg.style.getPropertyValue('--tutorial-pull')) };
    });
    await page.waitForTimeout(450);
    const before = await shot();
    assert.ok(Math.abs(before.end - before.y - before.pull) < 0.1);
    const privacy = page.locator('.cg-privacy-notice button');
    if (await privacy.isVisible()) await privacy.click();
    await page.waitForTimeout(200);
    const {x,y,end,pull} = await shot();
    assert.ok(Math.abs(pull - before.pull) < 0.1 && Math.abs(end - y - pull) < 0.1);
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x,end,{steps:4});
    const meter = page.locator('.aim-power[data-max-power]').first();
    await meter.waitFor();
    assert.match(await meter.innerText(), /17%/);
    assert.ok((await meter.boundingBox()).x > width / 2, 'power display must stay beside the board');
    await page.mouse.up();
    await page.locator('#feedback-start-stage').waitFor({timeout: 8000});
    assert.equal(await page.locator('#feedback-retry-opening').count(),0);
    await page.locator('#feedback-start-stage').click();
    const pair = page.locator('.stage-opening-pull');
    await pair.waitFor();
    assert.equal(await pair.locator('.tutorial-target-ring:visible').count(), 2);
    const middle = await shot(pair);
    const hint = page.locator('.opening-strength');
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    for (const [offset, arrow] of [[-8, '→'], [8, '←']]) {
      await page.mouse.move(middle.x + offset, middle.end);
      await hint.filter({hasText: arrow}).waitFor();
      assert.ok(await hint.evaluate(el => el.classList.contains('with-mark')));
    }
    if (width === 1077) {
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await pair.waitFor({state: 'detached'});
      await hint.waitFor({state: 'hidden'});
      await page.mouse.move(middle.x, middle.y);
      await page.mouse.down();
    }
    // The same 38% pull used to eject the shooter at −4px or win outright at +1px.
    const drift = width === 1077 ? -4 : width === 907 ? 1 : width === 1216 ? 4 : 0;
    await page.mouse.move(middle.x + drift, middle.end);
    await hint.filter({hasText: '38%'}).waitFor();
    assert.equal(await meter.innerText(), '38%');
    await page.mouse.up();
    await pair.waitFor({state: 'detached'});
    const result = page.locator('[data-shot-result="clean"]');
    await result.waitFor();
    assert.equal(await result.evaluate(el => getComputedStyle(el).animationName),
      width === 907 ? 'none' : 'chain-confirm');
    assert.equal(await page.locator('.match-seat[data-side="white"] .seat-score b').innerText(), '3');
    assert.equal(await page.locator('.match-seat[data-side="black"] .seat-score b').innerText(), '1');
    console.log('PASS first flick, correction and double knockout', width, height);
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
