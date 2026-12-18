import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href
  : '../../../.orca/ui-check/node_modules/playwright/index.mjs');

const root = resolve('dist-itch');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    const file = resolve(root, '.' + decodeURIComponent(path === '/' ? '/index.html' : path));
    if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    res.setHeader('Content-Type', mime[extname(file)] ?? 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [width, height] of [[800, 450], [390, 844], [1259, 683]]) {
    const context = await browser.newContext({ viewport: { width, height }, locale: 'en-US', serviceWorkers: 'block' });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await context.routeWebSocket('**/*', socket => socket.close());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin);
    const coach = page.locator('.tutorial-coach-card');
    const decline = page.locator('#play-consent button[value="no"]');
    await decline.or(coach).first().waitFor();
    if (await decline.isVisible()) await decline.click();
    await coach.waitFor();
    await page.locator('.tutorial-gesture').waitFor();
    assert.equal(await page.locator('#menu-account-btn:visible').count(), 0, 'first visit starts on tutorial');
    const signIn = page.locator('.tutorial-itch-sign-in');
    assert.equal(await signIn.textContent(), 'Sign in with itch.io');
    assert.equal(await signIn.isVisible(), true);
    assert.equal(await page.locator('.tutorial-itch-cancel').isVisible(), false);
    const box = await coach.boundingBox();
    const cta = await signIn.boundingBox();
    await page.locator('.classic-cancel-control').evaluate(element => { element.hidden = false; element.style.display = 'block'; });
    const cancel = await page.locator('.classic-cancel-control').boundingBox();
    assert.ok(box && cta && cancel);
    assert.ok(box.y >= 0 && box.y + box.height < height * .55, 'coach leaves room for aimboard');
    assert.ok(cta.x >= 0 && cta.x + cta.width <= width);
    assert.ok(cancel.y >= box.y + box.height, 'aim cancel stays below coach');
    if (width === 800) {
      await signIn.click();
      await page.locator('.tutorial-itch-status:not(:empty)').waitFor();
      assert.ok((await page.locator('.tutorial-itch-status').textContent()).includes('itch.io') ||
        (await page.locator('.tutorial-itch-status').textContent()).includes('popup'));
    }
    await page.locator('.tutorial-skip-button').click();
    await page.locator('.tutorial-itch-sign-in').waitFor({ state: 'detached' });
    await page.reload();
    await page.locator('#menu-recommendation-btn').waitFor();
    assert.equal(await decline.count(), 0, 'returning guests keep their consent choice');
    assert.equal(await page.locator('.tutorial-itch-sign-in').count(), 0, 'returning guest keeps menu/checkpoint path');
    const lobby = page.locator('.lobby-fit');
    const profile = await lobby.locator('#menu-account-btn img').boundingBox();
    assert.equal(profile?.width, width < 680 ? 36 : 42);
    assert.match(await lobby.locator('.lobby-hero-media').getAttribute('src'), /assets\/lobby\/hero\.webp$/);
    const start = await lobby.locator('#menu-recommendation-btn').boundingBox();
    const panel = await lobby.boundingBox();
    assert.ok(start && panel && start.y >= panel.y && start.y + start.height <= panel.y + panel.height, 'start visible before scrolling');
    if (width >= 800) {
      const row = await lobby.locator('.lobby-mode:visible').evaluateAll(cards => cards.map(card => card.getBoundingClientRect().top));
      assert.equal(new Set(row).size, 1, 'desktop modes share one row');
    }
    for (const mode of ['online', 'puzzle', 'hotseat']) {
      const card = lobby.locator(`.lobby-mode[data-game-mode="${mode}"]`);
      assert.ok(await card.isEnabled());
      const title = await card.locator('.lobby-mode-title').boundingBox();
      const detail = await card.locator('.lobby-mode-status').boundingBox();
      assert.ok(title && detail && title.y + title.height <= detail.y, 'mode title above status');
    }
    await page.locator('#menu-shop-btn').click();
    await page.locator('[data-sku="N01"]').click();
    await page.locator('.shop-action-row .shop-action').click();
    await page.locator('#lobby-account-dialog[open] #itch-auth-sign-in').waitFor();
    await page.locator('#lobby-account-dialog [data-lobby-sheet-close]').click();
    await page.locator('.cosmetic-shop[open] .shop-item.is-selected[data-sku="N01"]').waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS itch onboarding ${width}x${height}: direct first flick, guest CTA, board/cancel fit, returning lobby`);
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
