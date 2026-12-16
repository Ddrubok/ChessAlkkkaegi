import assert from 'node:assert/strict';
import { createServer } from 'vite';
import './headless-browser-env.mjs';
const vite = await createServer({ configFile: false, envFile: false, logLevel: 'error', define: { __CRAZYGAMES_BUILD__: 'true' }, server: { middlewareMode: true, hmr: false } });
try {
  const { getTutorialInputMode, hasFirstShotPracticeTarget, TutorialManager } = await vite.ssrLoadModule('/src/tutorial.ts');
  assert.deepEqual([1,2,3].map(s => getTutorialInputMode(s, 'basic')), ['classic','classic','classic']);
  assert.deepEqual([1,2,3,4,5].map(s => getTutorialInputMode(s, 'advanced')), ['classic','classic','billiards','billiards','billiards']);
  console.log('PASS tutorial input: basic pull/release, advanced pull/release then strike-point controls');
  assert.equal(hasFirstShotPracticeTarget('crazygames', 'basic', 1, false, ''), true);
  assert.equal(hasFirstShotPracticeTarget('crazygames', 'basic', 1, false, '', true), false, 'first visit teaches knockout');
  assert.equal(hasFirstShotPracticeTarget('crazygames', 'basic', 1, false, '?practiceTarget=on', true), true);
  for (const [portal, type, step, optional, query] of [
    ['itch', 'basic', 1, false, ''], ['web', 'basic', 1, false, ''],
    ['crazygames', 'basic', 2, false, ''], ['crazygames', 'advanced', 1, false, ''],
    ['crazygames', 'basic', 1, true, ''], ['crazygames', 'basic', 1, false, '?practiceTarget=off'],
  ]) assert.equal(hasFirstShotPracticeTarget(portal, type, step, optional, query), false);
  const labels = new Map();
  const readout = { dataset: {}, style: { setProperty(key, value) { labels.set(key, value); } } };
  const live = { aimRuntime: { powerReadout: readout, activeAim: { normalizedPower: .14 } } };
  const target = new TutorialManager();
  target.isActive = target.quickIntro = true;
  const { feedbackCopy } = await vite.ssrLoadModule('/src/feedback-copy.ts');
  assert.deepEqual(target.checkStepClear(1, [], false), { cleared: false, hint: feedbackCopy().missedPawn });
  assert.deepEqual(target.checkStepClear(1, [], true), { cleared: false, hint: feedbackCopy().pawnStillOn });
  assert.equal(target.checkStepClear(0, [], true).cleared, true);
  for (const [power, inRange] of [[.14, false], [.17, true], [.25, true], [.12, false]]) {
    live.aimRuntime.activeAim.normalizedPower = power;
    target.updateFirstShotPracticeTarget(live);
    assert.equal(readout.dataset.practiceInRange, String(inRange));
    assert.equal(labels.get('--practice-power-position'), `${Math.round(power * 100)}%`);
  }
  assert.match(readout.dataset.practiceTarget, /20%/);
  document.body.dataset = { firstShotPracticeTarget: 'true' };
  document.body.style = { removeProperty() {} };
  target.stop();
  assert.equal(document.body.dataset.firstShotPracticeTarget, undefined, 'tutorial exit clears the cue');
  console.log('PASS CrazyGames first-shot gate, A/B opt-out, and live retrace marker');
  const practice = new TutorialManager();
  practice.isActive = practice.powerPractice = true;
  assert.equal(practice.checkStepClear(1, [], false).cleared, false);
  for (const [power, displayed, expected] of [
    [.0001, '<1', false],
    [.2949, 29, false], [.295, 30, true], [.29804, 30, true], [.50222, 50, true], [.505, 51, false], [.5051, 51, false],
  ]) {
    practice.recordPracticeShot(power);
    const { cleared, hint } = practice.checkStepClear(1, [], false);
    assert.equal(cleared, expected, `practice shot displayed as ${displayed}%`);
    if (!expected) assert.ok(hint.includes(String(displayed)));
  }
  console.log('PASS practice outcomes match displayed 29/30/50/51%');
  const advanced = new TutorialManager();
  advanced.isActive = true;
  advanced.tutorialType = 'advanced';
  advanced.currentStep = 2;
  advanced.recordPracticeShot(.4, 'Pawn');
  assert.equal(advanced.checkStepClear(1, [{ type: 'Pawn' }], true).cleared, false, 'Pawn contact cannot complete the knight lesson');
  assert.ok(advanced.checkStepClear(0, [], true).hint, 'Wrong piece gets a hint even after knockout');
  advanced.recordPracticeShot(.4, 'Knight');
  assert.equal(advanced.checkStepClear(1, [{ type: 'Pawn' }], false).cleared, false, 'Knight must hit the enemy');
  assert.equal(advanced.checkStepClear(1, [{ type: 'Pawn' }], true).cleared, true);
  advanced.currentStep = 4;
  assert.equal(advanced.checkStepClear(0, [], true).cleared, false, 'Knockout without swapping cannot complete the king lesson');
  assert.ok(advanced.checkStepClear(0, [], true).hint);
  advanced.showKingSwapFollowup();
  assert.equal(advanced.checkStepClear(1, [{ type: 'Pawn' }], true).cleared, false, 'Swap still requires knockout');
  assert.equal(advanced.checkStepClear(0, [], true).cleared, true);
  console.log('PASS advanced knight and king lessons require the taught piece/action');
} finally { await vite.close(); }
