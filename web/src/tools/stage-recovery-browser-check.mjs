import assert from 'node:assert/strict';

// Use an isolated browser context with the project's web Vite server.
export async function checkStageRecovery(browser, origin) {
  const context = await browser.newContext();
  try {
    await context.route(origin + '/stage-test', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
    const first = await context.newPage(), second = await context.newPage();
    const claim = owner => import('/src/solo-run-lock.ts').then(m => m.claimSoloRunTab(owner));
    await first.goto(origin + '/stage-test');
    await second.goto(origin + '/stage-test');
    assert.equal(await first.evaluate(claim, null), 'acquired');
    assert.equal(await second.evaluate(claim, null), 'occupied');
    assert.equal(await second.evaluate(claim, 'another-owner'), 'acquired');
    await second.evaluate(async () => {
      const { startLobbyMode } = await import('/src/menu.ts');
      const { progressStorage } = await import('/src/progress-storage.ts');
      await progressStorage.activate(null, null);
      const runtime = { ready: true, visible: true, stageStartIssue: 'tabOccupied',
        onStartMode() { throw Error('occupied tab started a stage'); } };
      await startLobbyMode(runtime, 'stage', 1);
    });
    assert.ok(await second.locator('dialog[open] button[value=retry]').isVisible());
    await first.close();
    await second.reload();
    assert.equal(await second.evaluate(claim, null), 'acquired');
    const result = await second.evaluate(async () => {
      const { androidRunStore } = await import('/src/android-run-store.ts');
      const { createSoloRun, saveSoloRun, recordSoloRunResult, chooseSoloRunCard, readySoloRun, soloRunPayout } =
        await import('/src/solo-run.ts');
      const offer = recordSoloRunResult(createSoloRun(null, 1), 'white');
      if (!saveSoloRun(offer)) throw Error('could not seed a pre-upgrade checkpoint');
      const store = androidRunStore(null);
      const migrated = (await store.read()).run;
      const selected = chooseSoloRunCard(migrated, 'force');
      if (!await store.save(selected, false)) throw Error('card commit failed');
      const resumed = (await androidRunStore(null).read()).run;
      const ready = readySoloRun(resumed);
      if (!await store.save(ready, false)) throw Error('board commit failed');
      const other = androidRunStore('another-owner');
      return {
        stage: resumed.stage, force: resumed.cards.forceGrade, picks: resumed.cards.picksSoFar, points: soloRunPayout(resumed),
        other: (await other.read()).run, wrongOwner: await other.save(ready, false),
        staleSave: await store.save(selected, false), staleEnd: await store.clear(selected),
        cleared: await store.clear(ready), afterEnd: (await androidRunStore(null).read()).run,
      };
    });
    assert.deepEqual(result, { stage: 2, force: 1, picks: 1, points: 1, other: null, wrongOwner: false,
      staleSave: false, staleEnd: false, cleared: true, afterEnd: null });
  } finally { await context.close(); }
}
