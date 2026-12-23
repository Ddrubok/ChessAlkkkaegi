import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const playwright = process.env.PLAYWRIGHT_MODULE;
if (!playwright) throw new Error('Set PLAYWRIGHT_MODULE to an existing Playwright index.mjs');
const { chromium } = await import(pathToFileURL(resolve(playwright)).href);
const port = 4198;
const server = await createServer({ root: process.cwd(), mode: 'crazygames', logLevel: 'error', server: { host: '127.0.0.1', port, strictPort: true, hmr: false } });
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const cases = [2, 4, 5].flatMap(stage => [16, 24].map(fontSize => ({ stage, fontSize, width: 390, height: 844 })));
  cases.push({ stage: 2, fontSize: 16, width: 800, height: 450 }, { stage: 2, fontSize: 16, width: 821, height: 462 });
  for (const { stage, fontSize, width, height } of cases) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, serviceWorkers: 'block' });
    await page.routeWebSocket('**/*', socket => socket.close());
    await page.route('**/*', route => new URL(route.request().url()).origin === `http://127.0.0.1:${port}`
      && !route.request().redirectedFrom() ? route.continue() : route.abort());
    await page.route(`http://127.0.0.1:${port}/`, route => route.fulfill({ contentType: 'text/html', body: '<html><head><link rel="stylesheet" href="/src/solo-run.css"><link rel="stylesheet" href="/src/style.css"><link rel="stylesheet" href="/src/crazygames-progression.css"></head><body><main id="app"></main></body></html>' }));
    await page.goto(`http://127.0.0.1:${port}/`);
    const result = await page.evaluate(async ({ stageNumber, fontSize }) => {
      document.documentElement.style.fontSize = `${fontSize}px`;
      const [{ createMatchRuntime, showMatchResult }, { showNextFormation }, { UPGRADE_CARDS, createRunCardState }, { I18nManager }] = await Promise.all([
        import('/src/match.ts'), import('/src/stage-formation.ts'), import('/src/cards.ts'), import('/src/i18n.ts'),
      ]);
      I18nManager.setLanguage('en');
      const runtime = createMatchRuntime(document.querySelector('#app'), async () => {});
      const cards = ['size', 'giantPawn', 'proneStart'].map(id => UPGRADE_CARDS.find(card => card.id === id));
      let committed = 0;
      showMatchResult(runtime, 'white', 'stage', stageNumber - 1, async () => {}, cards, async () => { committed++; }, async () => {}, null,
        { size: { before: .1, after: .1, appliedValues: [{piece:'Pawn',stat:'size',before:1,after:1}] }, giantPawn: { pawnsLost: 4 } });
      showNextFormation(runtime, cards, { gameMode: 'stage', stageNumber, runCards: createRunCardState(), cardEffectScale: 1 }, await (await fetch('/assets/chess-set.meta.json')).json());
      const panel = runtime.overlay.querySelector('.match-result-panel');
      if (runtime.winnerHeading.textContent !== 'Upgrade Your Pieces' || document.activeElement !== runtime.winnerHeading ||
          runtime.cardChoices.querySelector('.cg-selected') || runtime.cardChoices.querySelectorAll('.cg-card-scope').length !== 3)
        throw Error('Upgrade target, scope or initial focus missing');
      if (innerWidth > innerHeight) {
        runtime.overlay.dataset.soloRunState = 'awaiting-card';
        const bounds = panel.getBoundingClientRect();
        const title = runtime.winnerHeading.getBoundingClientRect();
        const preview = panel.querySelector('.stage-formation').getBoundingClientRect();
        const choices = runtime.cardChoices.getBoundingClientRect();
        if (title.right > preview.left || preview.bottom > choices.top || panel.scrollTop !== 0)
          throw Error(`Reward header and choices misplaced at ${innerWidth}×${innerHeight}`);
        for (const el of panel.querySelectorAll('.upgrade-card, .cg-card-copy, .cg-card-effect:not(.cg-card-effect--full), summary')) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || r.left < bounds.left || r.right > bounds.right || r.top < bounds.top || r.bottom > Math.min(innerHeight, bounds.bottom))
            throw Error(`Reward clipped at ${innerWidth}×${innerHeight}: ${el.textContent}`);
        }
      }
      const whiteBefore = runtime.resultDetails.querySelectorAll('.formation-piece.white').length;
      const defaultPreview = runtime.resultDetails.querySelector('.stage-formation figcaption span')?.textContent ?? '';
      runtime.cardChoices.querySelectorAll('.upgrade-card')[1].focus();
      const whiteAfterGiant = runtime.resultDetails.querySelectorAll('.formation-piece.white').length;
      const focusedLabel = runtime.resultDetails.querySelector('.stage-formation figcaption span')?.textContent ?? '';
      const panelBottom = panel.getBoundingClientRect().bottom;
      const initialScroll = panel.scrollTop;
      const visible = [...runtime.cardChoices.querySelectorAll('.upgrade-card')].map(button => {
        const r = button.getBoundingClientRect();
        return r.width > 0 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.bottom <= Math.min(innerHeight, panelBottom) + 1;
      });
      const details = runtime.cardChoices.querySelector('.cg-card-details');
      details.querySelector('summary').click();
      const detailOpened = details.open && committed === 0;
      const last = runtime.cardChoices.querySelectorAll('.upgrade-card')[2];
      last.focus();
      const prone = runtime.resultDetails.querySelector('.formation-piece.prone') !== null;
      const focusedPreview = last.getAttribute('aria-describedby') === 'formation-preview-name' && !last.hasAttribute('aria-current') && committed === 0;
      const lines = [...runtime.resultDetails.querySelectorAll('.formation-shot-line')];
      if (stageNumber === 2) for (const [label, from, to] of [
        ['nearPawnShot', 'white-pawn-d3', 'black-pawn-d5'],
        ['farRookShot', 'white-rook-e1', 'black-rook-e8'],
      ]) {
        const board = runtime.resultDetails.querySelector('.formation-board');
        const line = board.querySelector(`[data-shot="${label}"]`);
        const start = board.querySelector(`[data-piece="${from}"]`);
        const end = board.querySelector(`[data-piece="${to}"]`);
        if (!line || line.style.left !== start.style.left || line.style.left !== end.style.left ||
          line.style.top !== end.style.top || Math.abs(parseFloat(getComputedStyle(line).bottom) -
          board.clientHeight * (1 - parseFloat(start.style.top) / 100)) > 1 ||
          !runtime.resultDetails.querySelector(`figcaption [data-shot="${label}"]`)?.textContent?.trim()) {
          throw Error(`Missing or misplaced ${label} on the selected card`);
        }
      }
      const hole = runtime.resultDetails.querySelector('.formation-hole') !== null;
      const rules = runtime.resultDetails.querySelector('.formation-rules')?.textContent ?? '';
      panel.scrollTop = panel.scrollHeight;
      return { visible, initialScroll, detailOpened, prone, focusedPreview, shotLines: lines.length, hole, rules, whiteBefore, whiteAfterGiant, defaultPreview, focusedLabel, committed, ineffectiveShown: runtime.cardChoices.textContent.includes('current value stays the same'), scrollable: panel.scrollHeight > panel.clientHeight, bottomReachable: Math.abs(panel.scrollTop + panel.clientHeight - panel.scrollHeight) <= 2 };
    }, { stageNumber: stage, fontSize });
    if (fontSize === 16) assert.ok(result.visible.every(Boolean), `Stage ${stage} at ${fontSize}px cards: ${JSON.stringify(result)}`);
    assert.ok(result.detailOpened && result.focusedPreview && result.prone && result.bottomReachable, `Stage ${stage} at ${fontSize}px interaction: ${JSON.stringify(result)}`);
    assert.ok(result.defaultPreview.includes('preview') && result.focusedLabel.includes('preview') && result.defaultPreview !== result.focusedLabel && result.committed === 0);
    if (fontSize === 16) assert.equal(result.initialScroll, 0, `Stage ${stage} initial view must not scroll`);
    else assert.ok(result.scrollable, `Stage ${stage} at large font should remain scrollable`);
    assert.ok(result.whiteBefore > result.whiteAfterGiant && result.ineffectiveShown, `Stage ${stage} card outcomes: ${JSON.stringify(result)}`);
    assert.equal(result.hole, stage === 5);
    assert.equal(result.shotLines, stage === 2 ? 2 : 0);
    if (stage === 5) assert.ok(result.rules.includes('20 seconds') && result.rules.includes('d4'));
    await page.close();
  }
  console.log('PASS CrazyGames reward previews at 390×844 (16/24px), 800×450 and 821×462: first-view choices, shot lines, focus, prone preview, hole and clock');
} finally {
  await browser.close();
  await server.close();
}
