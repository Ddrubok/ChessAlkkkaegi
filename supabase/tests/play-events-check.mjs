import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../../.orca/sql-check/node_modules/@electric-sql/pglite/dist/index.js';

const db = new PGlite();
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const room = uuid(40);
const base = { event_id: uuid(1), name: 'session_start', occurred_at: new Date().toISOString(),
  analytics_id: uuid(2), session_id: uuid(3), environment: 'production', platform: 'itch',
  build: '1.0.34-git-dirty-abc', mode: 'menu', match_id: null, campaign: null, details: { first_session: true } };
const event = (n, name, mode, match_id, details = {}) => ({ ...base, event_id: uuid(n), name, mode, match_id, details });
async function as(role, sql, params = [], uid = '') {
  await db.exec(`SET ROLE ${role}`);
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [uid]);
  try { return await db.query(sql, params); } finally { await db.exec('RESET ROLE'); }
}
const send = (events, role = 'anon', uid = '') => as(role,
  'SELECT public.record_play_events($1::jsonb) AS n', [JSON.stringify(Array.isArray(events) ? events : [events])], uid);
const count = async table => (await db.query(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n;
const invalid = async value => assert.rejects(send(value), /Invalid|Expected|outside retention|date\/time/i);

try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;`);
  const migration = await readFile(new URL('../migrations/202612180001_play_events.sql', import.meta.url), 'utf8');
  // A production installation can enable play analytics without the legacy account linker.
  await db.exec(migration);
  assert.equal((await db.query("SELECT to_regclass('public.marketing_identity_links') AS links")).rows[0].links, null);
  assert.equal((await send(base)).rows[0].n, 1);
  await db.exec("DELETE FROM public.marketing_events WHERE is_play");
  await db.exec(await readFile(new URL('../migrations/202610260001_marketing_events.sql', import.meta.url), 'utf8'));
  await db.exec(migration);
  await db.exec(migration);

  const good = [base,
    event(4, 'session_activity', 'menu', null), event(5, 'game_ready', 'menu', null),
    event(6, 'first_shot', 'tutorial', null), event(7, 'tutorial_start', 'tutorial', null, { tutorial: 'basic' }),
    event(8, 'tutorial_skip', 'tutorial', null, { tutorial: 'advanced' }),
    event(9, 'tutorial_complete', 'tutorial', null, { tutorial: 'basic' }),
    event(10, 'match_start', 'ai', uuid(20), { stage: 1 }),
    event(11, 'match_shot', 'ai', uuid(20), { stage: 1 }),
    event(12, 'first_ringout', 'ai', uuid(20), { stage: 1 }),
    event(13, 'match_end', 'ai', uuid(20), { stage: 1, outcome: 'win', resigned: false }),
    event(14, 'match_abort', 'ai', uuid(20), { stage: 10, reason: 'restart' }),
    event(15, 'upgrade_offer', 'ai', null, { stage: 1 }), event(16, 'upgrade_pick', 'ai', null, { stage: 1 }),
    event(17, 'match_start', 'friend', room), event(18, 'match_shot', 'friend', room),
    event(19, 'match_end', 'friend', room, { outcome: 'draw', resigned: false }),
    event(21, 'match_abort', 'ranked', room, { reason: 'disconnected' }),
    event(22, 'match_shot', 'ranked', room), event(23, 'match_shot', 'hotseat', uuid(20)),
    event(24, 'tutorial_start', 'tutorial', null, { tutorial: 'quick' }),
    event(25, 'tutorial_skip', 'tutorial', null, { tutorial: 'quick' }),
    event(26, 'rematch_start', 'friend', room, { previous_match_id: uuid(20) }),
    ...['weak','rejected','cancelled','interrupted','error'].map((issue, i) =>
      event(200 + i, 'input_issue', 'ai', uuid(20), { stage: 1, issue, control: i % 2 ? 'billiards' : 'classic' })),
    event(205, 'input_issue', 'tutorial', null, { issue: 'weak', control: 'classic' }),
    event(206, 'input_issue', 'friend', room, { issue: 'cancelled', control: 'billiards' }),
    event(207, 'input_issue', 'ranked', room, { issue: 'interrupted', control: 'classic' }),
    event(208, 'input_issue', 'hotseat', room, { issue: 'rejected', control: 'classic' }),
    ...['low','medium','high'].map((power, i) =>
      event(209 + i, 'shot_result', 'ai', uuid(20), { stage: 10, power, own_out: !!(i % 2), enemy_out: i === 2 })),
    event(212, 'turn_timeout', 'ai', uuid(20), { stage: 1 }),
    ...['lost','restored','protocol_error'].map((state, i) =>
      event(213 + i, 'connection_state', i % 2 ? 'friend' : 'ranked', room, { state })),
    event(216, 'frame_sample', 'ai', uuid(20), { stage: 1, quality: 'slow' }),
    event(217, 'frame_sample', 'friend', room, { quality: 'normal' }),
    event(218, 'frame_sample', 'ranked', room, { quality: 'slow' }),
    event(219, 'frame_sample', 'hotseat', room, { quality: 'normal' })];
  assert.equal((await send(good)).rows[0].n, good.length);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.marketing_events WHERE is_play')).rows[0].n, good.length);
  assert.equal((await send(good, 'authenticated', uuid(40))).rows[0].n, 0);
  assert.equal(await count('marketing_identity_links'), 0);
  assert.equal(await count('marketing_events'), good.length);
  assert.equal((await send({ ...good[0], analytics_id: uuid(99) })).rows[0].n, 0);
  assert.equal(await count('marketing_identity_links'), 0);
  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(as(role, 'SELECT * FROM public.marketing_events'), /permission denied/);
    await assert.rejects(as(role, 'SELECT * FROM public.marketing_identity_links'), /permission denied/);
    await assert.rejects(as(role, 'DELETE FROM public.marketing_events'), /permission denied/);
  }
  const bad = [
    { ...base, email: 'x@example.com' }, { ...base, campaign: {} }, { ...base, build: 'bad build' },
    { ...base, platform: 'desktop' }, { ...base, match_id: room }, { ...base, details: { stage: 1 } },
    event(50, 'session_activity', 'menu', null, { timer: 30 }),
    event(51, 'tutorial_start', 'tutorial', null), event(52, 'tutorial_skip', 'tutorial', uuid(20), { tutorial: 'basic' }),
    event(53, 'match_shot', 'ai', uuid(20)), event(54, 'match_shot', 'puzzle', uuid(20)),
    event(55, 'match_shot', 'friend', null), event(56, 'first_ringout', 'ai', null, { stage: 1 }),
    event(57, 'upgrade_pick', 'ai', uuid(20), { stage: 1 }), event(58, 'upgrade_offer', 'ai', null, { stage: 0 }),
    event(59, 'upgrade_offer', 'ai', null, { stage: 1.5 }),
    event(60, 'match_end', 'ai', uuid(20), { stage: 1, outcome: 'win' }),
    event(61, 'match_abort', 'ai', uuid(20), { stage: 1, reason: 'other' }),
    event(62, 'invite_created', 'ai', room),
    event(63, 'invite_created', 'friend', room),
    event(64, 'match_start', 'friend', `m-${'a'.repeat(64)}`),
    event(65, 'session_start', 'menu', null),
    { ...base, occurred_at: new Date(Date.now() - 91 * 86400_000).toISOString() },
    { ...base, occurred_at: new Date(Date.now() + 6 * 60_000).toISOString() },
    event(300, 'input_issue', 'menu', null, { issue: 'weak', control: 'classic' }),
    event(301, 'input_issue', 'puzzle', room, { issue: 'weak', control: 'classic' }),
    event(302, 'input_issue', 'ai', null, { stage: 1, issue: 'weak', control: 'classic' }),
    event(303, 'input_issue', 'tutorial', room, { issue: 'weak', control: 'classic' }),
    event(304, 'input_issue', 'ai', room, { issue: 'weak', control: 'classic' }),
    event(305, 'input_issue', 'friend', room, { stage: 1, issue: 'weak', control: 'classic' }),
    event(306, 'input_issue', 'friend', room, { issue: 'other', control: 'classic' }),
    event(307, 'input_issue', 'friend', room, { issue: 'weak', control: 'touch' }),
    event(308, 'input_issue', 'friend', room, { issue: 'weak', control: 'classic', x: 1 }),
    event(309, 'shot_result', 'friend', room, { stage: 1, power: 'low', own_out: false, enemy_out: true }),
    event(310, 'shot_result', 'ai', null, { stage: 1, power: 'low', own_out: false, enemy_out: true }),
    event(311, 'shot_result', 'ai', room, { power: 'low', own_out: false, enemy_out: true }),
    event(312, 'shot_result', 'ai', room, { stage: 1, power: 'max', own_out: false, enemy_out: true }),
    event(313, 'shot_result', 'ai', room, { stage: 1, power: 'low', own_out: 0, enemy_out: true }),
    event(314, 'shot_result', 'ai', room, { stage: 1, power: 'low', own_out: false, enemy_out: null }),
    event(315, 'turn_timeout', 'ranked', room, { stage: 1 }),
    event(316, 'turn_timeout', 'ai', null, { stage: 1 }),
    event(317, 'turn_timeout', 'ai', room, {}),
    event(318, 'connection_state', 'ai', room, { state: 'lost' }),
    event(319, 'connection_state', 'friend', null, { state: 'lost' }),
    event(320, 'connection_state', 'ranked', room, { state: 'online' }),
    event(321, 'connection_state', 'friend', room, { state: 'lost', stage: 1 }),
    event(322, 'frame_sample', 'menu', null, { quality: 'slow' }),
    event(220, 'frame_sample', 'tutorial', null, { quality: 'normal' }),
    event(323, 'frame_sample', 'tutorial', room, { quality: 'slow' }),
    event(324, 'frame_sample', 'ai', null, { stage: 1, quality: 'slow' }),
    event(325, 'frame_sample', 'ai', room, { quality: 'slow' }),
    event(326, 'frame_sample', 'ranked', room, { quality: 'fast' }),
    event(327, 'frame_sample', 'hotseat', room, { stage: 1, quality: 'normal' }),
    event(328, 'frame_sample', 'tutorial', null, { quality: 'normal', tutorial: 'basic' })
  ];
  for (const payload of bad) await invalid(payload);
  for (const key of Object.keys(base)) { const missing = { ...base }; delete missing[key]; await invalid(missing); }
  await invalid([event(70, 'game_ready', 'menu', null), bad[0]]);
  await invalid(Array.from({ length: 51 }, (_, i) => event(100 + i, 'game_ready', 'menu', null)));
  await assert.rejects(as('anon', 'SELECT public.record_play_events($1::jsonb)', ['{}']), /Invalid play event batch/);
  assert.equal(await count('marketing_events'), good.length);
  console.log('PASS play events: contracts, retries, atomic validation, auth isolation, permissions');
} finally { await db.close(); }
