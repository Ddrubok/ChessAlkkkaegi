// From web/, run against dist-staging or dist-itch with PLAYWRIGHT_MODULE pointing to playwright/index.mjs.
import assert from 'node:assert/strict';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';

const { chromium } = await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href);
const dist = resolve(process.argv[2] ?? 'dist-staging');
const origin = 'http://127.0.0.1:4173';
const id = '00000000-0000-4000-8000-000000000001';
const user = { id, email: 'player@example.invalid', role: 'authenticated', is_anonymous: false,
  user_metadata: { nickname: 'Tester' }, app_metadata: { provider: 'email' } };
const encoded = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: id, exp: Math.floor(Date.now()/1000) + 3600 }, 'fake'].map(encoded).join('.');
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const context = await browser.newContext({ locale: 'ko-KR', serviceWorkers: 'block' });
  context.setDefaultTimeout(9000);
  const errors = [];
  let writes = 0, failRead = false;
  const wallet = { balance: 20, owned: [], equipped: [] };
  await context.routeWebSocket('**/*', ws => ws.close());
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === origin && request.method() === 'GET') {
      const path = resolve(dist, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
      if (path.startsWith(dist + sep) && existsSync(path)) return route.fulfill({ path });
    }
    if (!url.hostname.endsWith('.supabase.co')) return route.abort();
    const reply = (json, status = 200) => route.fulfill({ json, status });
    const failure = () => reply({ message: 'Simulated interruption' }, 503);
    const method = url.pathname.split('/').at(-1);
    if (method === 'token') return reply({ user, access_token: token, refresh_token: 'fake', expires_in: 3600, token_type: 'bearer' });
    if (method === 'user') return reply(user);
    if (method === 'profiles') {
      const profile = { id, nickname: 'Tester', classic_mmr: 1000, strategy_mmr: 1000 };
      return reply(request.headers().accept?.includes('object') ? profile : [profile]);
    }
    if (method.startsWith('get_account_progress')) return reply({
      data: {}, revision: 0, capabilities: [request.postDataJSON().p_client_capability],
    });
    if (method === 'get_shop_v1') return failRead ? failure() : reply(wallet);
    if (method === 'buy_shop_v1') {
      // Lose the response after committing. Also lose the first confirmation read on item two.
      wallet.owned.push(request.postDataJSON().p_sku);
      wallet.balance -= 10;
      failRead = ++writes === 2;
      return failure();
    }
    return reply({}, 404);
  });

  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  const decline = page.locator('#play-consent button[value="no"]');
  await decline.or(page.locator('.tutorial-soft-opening')).first().waitFor();
  if (await decline.isVisible()) await decline.click();
  await page.locator('.tutorial-soft-opening').waitFor();
  await page.locator('.return-menu-button').click();
  await page.locator('[data-menu-confirm]').click();
  await page.locator('#menu-shop-btn').click();
  const action = page.locator('.shop-action-row .shop-action');
  await page.locator('[data-sku="N01"]').click();
  await action.click();
  if (await page.locator('#itch-account-login').isVisible()) {
    await page.locator('#lobby-account-dialog [data-lobby-sheet-close]').click();
  } else {
    await page.locator('#auth-tab-guest').click();
  }
  await page.locator('.shop-item.is-selected[data-sku="N01"]').waitFor();
  await action.click();
  const login = page.locator('#itch-account-login:visible');
  if (await login.count()) {
    await login.locator('input[name=email]').fill(user.email);
    await login.locator('input[name=password]').fill('local-test-only');
    await login.locator('button[type=submit]').click();
  } else {
    await page.locator('#login-email-input').fill(user.email);
    await page.locator('#login-pw-input').fill('local-test-only');
    await page.locator('#btn-login-submit').click();
  }
  await page.locator('.shop-balance', { hasText: '인장 20' }).waitFor();
  await page.locator('.shop-item.is-selected[data-sku="N01"]').waitFor();
  const buy = async () => {
    await action.click();
    await page.locator('.shop-confirm .shop-action').click();
  };
  await buy();
  await action.filter({ hasText: '장착' }).waitFor();
  assert.equal(await page.locator('.shop-balance').innerText(), '인장 10');
  await page.locator('[data-sku="B01"]').click();
  await buy();
  await action.filter({ hasText: '다시 조회' }).waitFor();
  assert.equal(await page.locator('.shop-balance').innerText(), '인장 —');
  failRead = false;
  await action.click();
  await action.filter({ hasText: '장착' }).waitFor();
  assert.equal(await page.locator('.shop-balance').innerText(), '인장 0');
  assert.deepEqual(wallet.owned, ['N01', 'B01']);
  assert.deepEqual(errors, []);
  console.log('PASS guest login, selected item, lost purchase responses and read-only retry');
} finally {
  await browser.close();
}
