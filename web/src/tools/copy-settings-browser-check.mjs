import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href : 'playwright');
const output = process.env.COPY_SETTINGS_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const server = await createServer({ root: process.cwd(), mode: 'staging', cacheDir: process.env.COPY_SETTINGS_CACHE, logLevel: 'error', server: { host: '127.0.0.1', port: Number(process.env.COPY_SETTINGS_PORT || 0), strictPort: true, hmr: false } });
await server.listen();
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
const failures = [];
const check = (name, action) => { try { action(); console.log('PASS', name); } catch (error) { failures.push(`${name}: ${error.message}`); console.log('FAIL', name, error.message); } };
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'no-preference', serviceWorkers: 'block' });
  await context.addInitScript(() => {
    localStorage.setItem('app_language', 'ko');
    localStorage.setItem('ca_logged_in_user', 'true');
    localStorage.setItem('has_completed_tutorial', 'skipped');
    localStorage.setItem('ca_guest_meta_v1', JSON.stringify({ has_completed_tutorial: 'skipped' }));
  });
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await context.routeWebSocket('**/*', socket => socket.close());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const snap = async name => {
    if (!output) return;
    await page.evaluate(async () => {
      await Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
    });
    await page.screenshot({ path: resolve(output, `${name}.png`) });
  };
  const language = code => page.evaluate(async code => {
    const { I18nManager } = await import('/src/i18n.ts');
    I18nManager.setLanguage(code);
  }, code);
  const lobby = () => page.locator('.main-menu-panel.lobby-fit').waitFor({ timeout: 60000 });
  const quit = async () => {
    await page.locator('.return-menu-button').click();
    await page.locator('[data-pause-return]').click();
    await page.locator('[data-menu-confirm]').click();
    await page.waitForFunction(() => document.querySelector('.main-menu-panel.lobby-fit')?.checkVisibility() || [...document.querySelectorAll('.match-result-overlay:not(.menu-confirm-overlay) button')].some(button => button.checkVisibility()));
    const resultButtons = page.locator('.match-result-overlay:not(.menu-confirm-overlay) button:visible');
    if (await resultButtons.count()) await resultButtons.last().click();
    await lobby();
  };
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`);
  await lobby();
  const sounds = { ko: '소리', en: 'Sound', ja: '音', 'zh-CN': '声音', de: 'Ton', fr: 'Son', es: 'Sonido', ru: 'Звук', 'pt-BR': 'Som' };
  const motionLabels = { ko: '연출 최소화', en: 'Reduce motion', ja: '演出を最小化', 'zh-CN': '减少动态效果', de: 'Bewegung reduzieren', fr: 'Réduire les animations', es: 'Reducir movimiento', ru: 'Уменьшить движение', 'pt-BR': 'Reduzir movimento' };
  const descriptions = { ko: '메뉴·결과·발사 장식 효과를 줄입니다. 게임 진행과 조작은 그대로 유지됩니다.', en: 'Reduce menu, result and launch effects. Gameplay and controls stay the same.', ja: 'メニュー・結果・発射の演出を減らします。ゲーム進行と操作は変わりません。', 'zh-CN': '减少菜单、结果和发射的装饰效果，不改变游戏进程和操作。', de: 'Reduziert Menü-, Ergebnis- und Schusseffekte. Spielablauf und Steuerung bleiben gleich.', fr: 'Réduit les effets des menus, résultats et tirs, sans modifier le jeu ni les commandes.', es: 'Reduce efectos de menús, resultados y lanzamientos, sin cambiar el juego ni los controles.', ru: 'Меньше эффектов меню, результатов и выстрелов. Игра и управление не меняются.', 'pt-BR': 'Reduz efeitos de menus, resultados e lançamentos, sem alterar o jogo ou os controles.' };
  const systemNotes = { ko: '운영체제의 동작 줄이기도 항상 적용됩니다.', en: 'Your operating system’s reduced-motion preference always applies.', ja: 'OSの視差効果を減らす設定も常に適用されます。', 'zh-CN': '始终遵循操作系统的减少动态效果设置。', de: 'Die Systemeinstellung für reduzierte Bewegung wird immer berücksichtigt.', fr: 'Le réglage de réduction des animations du système reste prioritaire.', es: 'Siempre se respeta la preferencia de movimiento reducido del sistema.', ru: 'Системная настройка уменьшения движения применяется всегда.', 'pt-BR': 'A preferência de movimento reduzido do sistema é sempre respeitada.' };
  for (const [code, sound] of Object.entries(sounds)) {
    await language(code);
    await page.locator('#menu-sound-btn').click();
    const display = await page.locator('#settings-tab-content').innerText();
    const toggle = page.locator('#settings-reduce-motion-toggle');
    const described = await toggle.getAttribute('aria-describedby');
    const accessibleDescription = await page.evaluate(id => document.getElementById(id)?.textContent, described);
    check(`${code} motion explanation belongs to display`, () => {
      assert.ok(described, 'Reduce motion needs an accessible explanation');
      assert.equal(accessibleDescription, `${descriptions[code]} ${systemNotes[code]}`);
      assert.ok(display.includes(descriptions[code]), 'Display includes the effect description');
      assert.ok(display.includes(systemNotes[code]), 'Display includes the localized OS note');
    });
    const initial = await toggle.getAttribute('aria-pressed');
    await toggle.click();
    const changed = await toggle.getAttribute('aria-pressed');
    check(`${code} display motion control changes preference`, () => assert.notEqual(changed, initial));
    await snap(`${code}-display`);
    await page.locator('#tab-btn-sound').click();
    const soundLabel = (await page.locator('#tab-btn-sound').innerText()).trim();
    check(`${code} sound-only tab`, () => assert.equal(soundLabel, sound));
    const duplicateMotionControls = await page.getByRole('tabpanel').getByRole('checkbox', { name: motionLabels[code], exact: true }).count();
    check(`${code} sound tab has no motion control`, () => assert.equal(duplicateMotionControls, 0, 'Motion belongs only in Display'));
    await snap(`${code}-sound`);
    await page.locator('#tab-btn-display').click();
    assert.notEqual(await toggle.getAttribute('aria-pressed'), initial, 'Motion choice survives tab changes');
    await toggle.click();
    await page.keyboard.press('Escape');
  }
  const animationCount = () => page.evaluate(async () => {
    const { playUiMotion } = await import('/src/ui-motion.ts');
    const element = document.createElement('div');
    document.body.append(element);
    try {
      playUiMotion(element, 'panel');
      const animations = element.getAnimations();
      const count = animations.length;
      animations.forEach(animation => animation.cancel());
      return count;
    } finally { element.remove(); }
  });
  const reloadSettings = async () => {
    await page.reload();
    await lobby();
    await page.locator('#menu-sound-btn').click();
  };
  await language('ko');
  await page.locator('#menu-sound-btn').click();
  const motionToggle = page.locator('#settings-reduce-motion-toggle');
  assert.equal(await motionToggle.getAttribute('aria-pressed'), 'false');
  await motionToggle.click();
  await reloadSettings();
  const savedOn = await motionToggle.getAttribute('aria-pressed');
  const locallyReducedAnimations = await animationCount();
  check('Reduced-motion choice persists on reload', () => {
    assert.equal(savedOn, 'true');
    assert.equal(locallyReducedAnimations, 0, 'Saved reduction suppresses actual panel animations');
  });
  await motionToggle.click();
  await reloadSettings();
  const savedOff = await motionToggle.getAttribute('aria-pressed');
  const normalAnimations = await animationCount();
  check('Full-motion choice persists on reload', () => {
    assert.equal(savedOff, 'false');
    assert.equal(normalAnimations, 1, 'Animations resume with both preferences off');
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.documentElement.classList.contains('ui-motion-reduced'));
  const localChoiceWithOs = await motionToggle.getAttribute('aria-pressed');
  const osReducedAnimations = await animationCount();
  check('OS reduced motion overrides the saved off choice', () => {
    assert.equal(localChoiceWithOs, 'false', 'OS preference must not rewrite the local choice');
    assert.equal(osReducedAnimations, 0, 'OS reduction suppresses actual panel animations');
  });
  await reloadSettings();
  const localChoiceAfterOsReload = await motionToggle.getAttribute('aria-pressed');
  const osReducedAnimationsAfterReload = await animationCount();
  check('OS reduced motion applies on initial load', () => {
    assert.equal(localChoiceAfterOsReload, 'false');
    assert.equal(osReducedAnimationsAfterReload, 0);
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => !document.documentElement.classList.contains('ui-motion-reduced'));
  const animationsAfterOsReset = await animationCount();
  check('Removing OS reduction restores the saved off choice', () => assert.equal(animationsAfterOsReset, 1));
  await page.keyboard.press('Escape');
  await language('ru');
  await page.locator('#menu-account-btn').click();
  const records = await page.locator('.lobby-fit-dialog[open] .menu-tier-record').allTextContents();
  check('Russian wins and losses are distinguishable', () => assert.ok(records.length && records.every(record => record === '0В 0Н 0П')));
  await snap('ru-record');
  await page.keyboard.press('Escape');
  await language('ko');
  const tutorialName = await page.locator('#menu-tutorial-btn').innerText();
  await page.locator('#menu-tutorial-btn').click();
  check('lobby tutorial keeps its name', () => assert.ok(tutorialName.includes('튜토리얼')));
  await page.locator('[data-first-flick]').click();
  await page.locator('.tutorial-skip-button').waitFor();
  const guide = await page.locator('.tutorial-coach-overlay').innerText();
  check('pawn safety explains remaining on board', () => assert.match(guide, /에서 놓아 내 폰이 판에 남게 하세요\./));
  await snap('ko-pawn-guide');
  await page.locator('.tutorial-skip-button').click();
  if (!(await page.locator('.main-menu-panel.lobby-fit').isVisible())) await quit();
  await lobby();
  await page.locator('[data-game-mode="stage"]').first().click();
  await page.locator('#pve-start-btn').click();
  await page.locator('.return-menu-button').waitFor();
  const guides = { ko: '조작법과 규칙', en: 'Controls & Rules', ru: 'Управление и правила', es: 'Guía y reglas', de: 'Anleitung & Regeln' };
  const seats = { ko: ['나', '상대'], en: ['You', 'Rival'], ru: ['Вы', 'Соперник'], es: ['Tú', 'Rival'], de: ['Du', 'Gegner'] };
  for (const [code, label] of Object.entries(guides)) {
    await language(code);
    await page.locator('.return-menu-button').click();
    const link = page.locator('[data-pause-guide]');
    const text = await link.innerText();
    check(`${code} pause guide label`, () => assert.equal(text, label));
    assert.equal(await link.getAttribute('href'), './guide.html');
    assert.equal(await link.getAttribute('target'), '_blank');
    const summary = await page.locator('[data-pause-context]').innerText();
    check(`${code} AI pause uses player roles`, () => assert.ok(seats[code].every(seat => summary.includes(seat)), summary));
    await snap(`${code}-stage-pause`);
    await page.locator('[data-pause-resume]').click();
  }
  await language('ko');
  await page.locator('.return-menu-button').click();
  await page.locator('[data-pause-return]').click();
  await page.locator('[data-menu-confirm]').click();
  const result = page.locator('.match-result-overlay:not(.menu-confirm-overlay):visible');
  const resultText = await result.innerText();
  check('Korean earned points punctuation', () => assert.match(resultText, /획득 포인트: \d+점/));
  await snap('ko-earned-points');
  await result.locator('button:visible').last().click();
  await lobby();
  await language('es');
  await page.locator('[data-game-mode="hotseat"]').first().click();
  await page.locator('[data-map-action="start"]').click();
  const billiards = await page.locator('[data-mode="billiards"]').getAttribute('aria-label');
  check('Spanish billiards accessible name', () => assert.equal(billiards, 'Billar'));
  await snap('es-billiards');
  for (const [code, expected] of Object.entries({ ko: ['백(선공)', '흑(후공)'], en: ['White', 'Black'], ru: ['Белые', 'Черные'], es: ['Blancas', 'Negras'], de: ['Weiß', 'Schwarz'] })) {
    await language(code);
    await page.locator('.return-menu-button').click();
    const summary = await page.locator('[data-pause-context]').innerText();
    check(`${code} hotseat keeps color names`, () => assert.ok(expected.every(color => summary.includes(color)), summary));
    await snap(`${code}-hotseat-pause`);
    await page.locator('[data-pause-resume]').click();
  }
  await quit();
  await language('ko');
  await page.evaluate(async () => {
    const { progressStorage: store } = await import('/src/progress-storage.ts');
    const key = 'chessAlkkagi.meta.maxStage';
    let row = { data: { [key]: '3' }, revision: 1 };
    const client = { rpc: async (name, args) => {
      if (name === 'get_account_progress') return { data: structuredClone(row) };
      if (name !== 'save_account_progress') return { error: { code: 'PGRST202' } };
      if (args.p_expected_revision !== row.revision) return { error: { code: '40001' } };
      row = { data: args.p_data, revision: row.revision + 1 };
      return { data: structuredClone(row) };
    } };
    await store.activate(client, 'copy-settings-regression');
    row = { data: { [key]: '6' }, revision: 2 };
    store.setItem(key, '5');
    await store.flush();
    if (!store.conflict || store.ready) throw Error('Conflict fixture did not block writes');
  });
  await page.locator('#progress-use-server').waitFor();
  await snap('ko-save-conflict');
  const conflictActions = await page.locator('.main-menu-panel button:visible').evaluateAll(buttons => buttons.map(button => button.id));
  check('A save conflict offers only actions that act, not a Retry that does nothing', () => {
    assert.equal(conflictActions.includes('progress-retry'), false);
    assert.equal(conflictActions.includes('progress-use-server'), true);
  });
  await page.evaluate(async () => { const { progressStorage } = await import('/src/progress-storage.ts'); progressStorage.suspend(); });
  await context.close();
} finally {
  await browser.close();
  await server.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log('PASS copy/settings browser regression checks');
