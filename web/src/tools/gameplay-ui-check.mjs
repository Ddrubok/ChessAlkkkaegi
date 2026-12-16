import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { createServer } from 'vite';
import './headless-browser-env.mjs';

const vite = await createServer({ configFile: false, envFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false } });
try {
  const { showMatchResult } = await vite.ssrLoadModule('/src/match.ts');
  const element = () => ({
    hidden: false, disabled: false, dataset: {}, textContent: '',
    classList: { add() {}, remove() {}, toggle() {} },
    replaceChildren() {}, querySelector: () => null, focus() {},
  });
  await test('Local 2P results offer a lobby exit', async () => {
   for (const winner of ['white', 'black', 'draw']) {
    const runtime = {
      overlay: element(), resultKicker: element(), winnerHeading: element(),
      resultDetails: element(), actionStatus: element(), restartButton: element(),
      menuButton: element(), cardChoices: element(),
    };
    await showMatchResult(runtime, winner, 'hotseat', 1, async () => {}, [], null, async () => {});
    assert.equal(runtime.menuButton.hidden, false, 'Local 2P results offer a lobby exit');
    assert.equal(runtime.menuButton.disabled, false);
    assert.equal(runtime.restartButton.hidden, false);
   }
  });

  await test('Promotion consumes only the first choice', async () => {
  const { openPromotionModal } = await vite.ssrLoadModule('/src/promotion-modal.ts');
  const choices = ['Queen', 'Rook', 'Bishop', 'Knight'].map(pieceType => {
    let listener;
    return {
      dataset: { pieceType }, disabled: false,
      addEventListener: (_, callback) => { listener = callback; },
      click() { listener(); },
    };
  });
  document.querySelector = () => null;
  document.createElement = () => ({
    ...element(), appendChild() {}, remove() {},
    querySelectorAll: () => choices,
  });
  const selected = [];
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    openPromotionModal('pawn', 'white', type => selected.push(type));
    choices[0].click();
    choices[0].click();
    choices[1].click();
    mock.timers.tick(120);
    assert.deepEqual(selected, ['Queen'], 'Fast repeat and cross-choice taps promote exactly once');
  } finally {
    mock.timers.reset();
  }
  });
} finally {
  await vite.close();
}
