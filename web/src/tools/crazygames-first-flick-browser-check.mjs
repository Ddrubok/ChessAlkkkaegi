// Run after build:crazygames with PLAYWRIGHT_MODULE pointing to Playwright's index.mjs.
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
    await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
    await page.routeWebSocket('**/*', socket => socket.close());
    await page.goto(base);
    page.setDefaultTimeout(10000);
    const guide = page.locator('.tutorial-soft-opening');
    await guide.waitFor();
    const shot = () => guide.evaluate(svg => {
      const center = svg.querySelector('circle'), path = svg.querySelector('path');
      const end = Number(path.getAttribute('d').match(/V ([\d.]+)/)[1]);
      return { x: center.cx.baseVal.value, y: center.cy.baseVal.value, end,
        pull: parseFloat(svg.style.getPropertyValue('--tutorial-pull')) };
    });
    await page.waitForTimeout(450);
    const before = await shot();
    assert.ok(Math.abs(before.end - before.y - before.pull) < 0.1);
    await page.locator('.cg-privacy-notice button').click();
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
    console.log('PASS', width, height, pull);
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
