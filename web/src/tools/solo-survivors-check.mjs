import './headless-browser-env.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } });
try {
  const { getStageOneSurvivorsBest: get, recordStageOneSurvivorsBest: record,
    stageOneSurvivorsKey: key, formatStageOneSurvivorsGoal: format } = await vite.ssrLoadModule('/src/solo-survivors.ts');
  const { SUPPORTED_LANGUAGES } = await vite.ssrLoadModule('/src/i18n.ts');
  const values = new Map();
  const storage = {
    getItem: k => values.get(k) ?? null,
    setItem: (k, v) => { values.set(k, v); },
  };

  assert.equal(get(null, storage, 'itch'), null);
  assert.equal(record(null, 1, storage, 'itch'), 1);
  assert.equal(record(null, 1, storage, 'itch'), 1);
  assert.equal(record(null, 0, storage, 'itch'), 1);
  assert.equal(record(null, 4, storage, 'itch'), 1);
  assert.equal(record(null, 2.5, storage, 'itch'), 1);
  assert.equal(record(null, 3, storage, 'itch'), 3);
  assert.equal(record(null, 2, storage, 'itch'), 3);
  assert.equal(get(null, storage, 'crazygames'), null, 'platforms must be isolated');
  assert.equal(get('account-a', storage, 'itch'), null, 'guest and account must be isolated');
  assert.equal(record('account-a', 2, storage, 'itch'), 2);
  assert.equal(get('account-b', storage, 'itch'), null, 'accounts must be isolated');
  assert.equal(get('guest', storage, 'itch'), null, 'literal account guest must not alias anonymous guest');
  assert.equal(get('', storage, 'itch'), null, 'invalid owner must not use a namespace');
  assert.equal(record('', 2, storage, 'itch'), null);

  values.set(key('account-a', 'itch'), '{bad json');
  assert.equal(get('account-a', storage, 'itch'), null, 'corrupt data is ignored');
  assert.equal(record('account-a', 2, storage, 'itch'), 2, 'a valid win repairs corrupt data');
  for (const corrupt of ['0', '4', '2.5', 'NaN', '01', '{}']) {
    values.set(key('account-a', 'itch'), corrupt);
    assert.equal(get('account-a', storage, 'itch'), null, `invalid stored value ${corrupt}`);
  }
  const blocked = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
  assert.equal(get(null, blocked, 'itch'), null);
  assert.equal(record(null, 2, blocked, 'itch'), null);
  let unsafeWrite = false;
  const readBlocked = { getItem() { throw Error('blocked'); }, setItem() { unsafeWrite = true; } };
  assert.equal(record(null, 2, readBlocked, 'itch'), null);
  assert.equal(unsafeWrite, false, 'failed read must not overwrite a potentially higher best');
  const writeBlocked = { getItem() { return '1'; }, setItem() { throw Error('blocked'); } };
  assert.equal(record(null, 2, writeBlocked, 'itch'), 1, 'failed write cannot claim a new best');
  assert.equal(get(null, null, 'itch'), null);

  assert.equal(SUPPORTED_LANGUAGES.length, 9);
  for (const { code } of SUPPORTED_LANGUAGES) {
    assert.equal(format(null, code), null);
    for (const best of [1, 2, 3]) {
      const message = format(best, code);
      assert.ok(message?.includes(`${best}`), `${code}: best ${best}`);
      assert.ok(!message.includes('{'), `${code}: unresolved placeholder`);
      if (best < 3) assert.ok(message.includes(`${best + 1}`), `${code}: achievable next goal`);
      else assert.ok(!message.includes('4'), `${code}: no impossible fourth-piece goal`);
    }
  }
  console.log('PASS Stage 1 survivors: owner/platform isolation, monotonic 1–3, corrupt/blocked storage, 9 locales');
} finally {
  await vite.close();
}
