import assert from 'node:assert/strict';
import { reportPlayFunnel, renderPlayReport } from './play-funnel.mjs';

const base = Date.parse('2026-10-01T00:00:00Z');
const iso = minute => new Date(base + minute * 60000).toISOString();
let next = 0;
const e = (name, minute, extra = {}) => ({
  event_id: `event-${++next}`, analytics_id: 'private-a', session_id: 'private-session',
  occurred_at: iso(minute), recorded_at: iso(minute), environment: 'production', platform: 'itch',
  build: 'b1', mode: 'menu', match_id: null, details: {}, name, ...extra,
});
const ai = (name, minute, stage, match, details = {}) => e(name, minute, { mode: 'ai', match_id: match,
  details: { stage, ...details } });
const rows = [
  e('session_start', 0), e('game_ready', 1),
  e('tutorial_skip', 2, { mode: 'tutorial', details: { tutorial: 'basic' } }),
  ai('match_start', 3, 7, 'unrelated'), ai('match_shot', 4, 7, 'unrelated'),
  ai('match_start', 5, 1, 'failed'), ai('match_shot', 6, 1, 'failed'),
  ai('match_abort', 7, 1, 'failed', { reason: 'restart' }),
  ai('match_start', 8, 1, 'winning'), ai('match_shot', 9, 1, 'winning'),
  ai('first_ringout', 10, 1, 'winning'), ai('match_end', 11, 1, 'winning', { outcome: 'win' }),
  ai('upgrade_offer', 12, 1, null), ai('upgrade_pick', 13, 1, null),
  ai('match_start', 14, 2, 'second'), ai('match_shot', 15, 2, 'second'),
];
const run = (input, minute = 60, options = {}) => reportPlayFunnel(input, { asOf: iso(minute), platform: 'itch', ...options });
const r = run([...rows].reverse().concat(rows[10]));
assert.equal(r.events, rows.length);
assert.equal(r.sessions, 1);
assert.equal(r.steps.stage2_shot.reached, 1);
assert.equal(r.steps.stage1_clear.reached, 1);
assert.equal(r.tutorial.basic.skip, 1);
assert.equal(r.tutorial.basic.complete, 0);
assert.equal(r.session_state.idle_30m, 1);
assert.equal(r.last_observed_step.stage2_shot.idle, 1);
assert.equal(r.observed_span_ms.maximum, 15 * 60000);
assert.doesNotMatch(JSON.stringify(r), /private-|"winning"|"failed"|"second"/);
assert.doesNotMatch(renderPlayReport(r), /private-|winning|failed|second|NaN|undefined/);
assert.match(renderPlayReport(r), /2단계 직접 발사 \| 1/);
assert.match(renderPlayReport(run([], 1, { environment: 'qa' })), /테스트 자료/);
assert.equal(run(rows, 20).session_state.pending_30m, 1);
assert.equal(run(rows, 20).last_observed_step.stage2_shot.pending, 1);
assert.equal(run(rows, 60, { build: 'other' }).sessions, 0);
assert.equal(reportPlayFunnel(rows, { asOf: iso(60) }).sessions, 1);

const noReady = [e('session_start', 0), ai('match_start', 1, 1, 'too-early'), ai('match_shot', 2, 1, 'too-early'), e('game_ready', 3)];
assert.equal(run(noReady).steps.stage1_start.reached, 0);
const unrelated = rows.filter(x => x.name !== 'first_ringout').concat(ai('first_ringout', 10, 3, 'other'));
assert.equal(run(unrelated).steps.stage1_ringout.reached, 0);
assert.equal(run(unrelated).steps.stage1_clear.reached, 0);
const lateRingout = rows.map(x => x.name === 'first_ringout' ? { ...x, occurred_at: iso(12) } : x);
assert.equal(run(lateRingout).steps.stage1_clear.reached, 0);
const secondGame = rows.concat(ai('match_start', 16, 1, 'later'), ai('match_shot', 17, 1, 'later'));
assert.equal(run(secondGame).steps.stage1_start.reached, 1);
const anotherSession = rows.map(x => ({ ...x, event_id: `${x.event_id}-new`, session_id: 'private-other' }));
assert.equal(run(rows.concat(anotherSession)).sessions, 2);
assert.equal(run(rows.concat(anotherSession)).steps.stage1_clear.reached, 2);
assert.equal(run(rows.concat(e('session_activity', 50))).session_state.pending_30m, 1);
const late = rows.map(x => x.name === 'upgrade_pick' ? { ...x, recorded_at: iso(70) } : x);
assert.equal(run(late).steps.upgrade_offer.reached, 1);
assert.equal(run(late).steps.upgrade_pick.reached, 0);
const bypass = [e('session_start', 0), e('game_ready', 1), e('tutorial_complete', 2, { mode: 'tutorial', details: { tutorial: 'advanced' } })];
assert.equal(run(bypass).tutorial.advanced.complete, 1);
assert.equal(run(bypass).tutorial.basic.skip, 0);
assert.equal(run(bypass).open_matches.unconfirmed_24h, 0);
assert.equal(run(rows.slice(1)).steps.game_ready.reached, 0);
assert.equal(run(rows.slice(1)).last_observed_step.missing_start.idle, 1);
assert.equal(r.by_stage[1].starts, 2);
assert.equal(r.by_stage[1].wins, 1);
assert.equal(r.stage1_first_ringout_ms.median, 5 * 60000);
assert.equal(run(rows.slice(0, -1)).steps.stage2_shot.reached, 0);
assert.equal(run(rows.slice(0, -1).concat(ai('match_shot', 15, 2, 'wrong'))).steps.stage2_shot.reached, 0);
assert.equal(run(rows.filter(x => x.name !== 'match_shot')).steps.stage1_ringout.reached, 0);
const loss = [e('session_start', 0), e('game_ready', 1), ai('match_start', 2, 1, 'x'), ai('match_end', 3, 1, 'x', { outcome: 'loss' })];
assert.equal(run(loss, 15).by_stage[1].losses_in_idle_sessions, 0);
assert.equal(run(loss).by_stage[1].losses_without_later_match_in_idle_session, 1);
assert.equal(run(loss.concat(ai('match_start', 4, 1, 'y'))).by_stage[1].losses_without_later_match_in_idle_session, 0);
const disconnected = [e('match_start', 0, { mode: 'ranked', match_id: 'p' }),
  e('match_abort', 2, { mode: 'ranked', match_id: 'p', details: { reason: 'disconnected' } })];
assert.equal(run(disconnected).match_aborts.disconnected, 1);
assert.deepEqual(run(disconnected, 1500).open_matches, { unconfirmed_24h: 0, pending: 0 });
const open = [ai('match_start', 2, 3, 'z'), { ...ai('match_shot', 5, 3, 'z'), recorded_at: iso(60) }];
assert.equal(run(open, 1499).open_matches.pending, 1);
assert.equal(run(open, 1500).open_matches.unconfirmed_24h, 1);
assert.equal(run(open.concat({ ...ai('match_end', 65, 3, 'z', { outcome: 'win' }), session_id: 'later' }), 1500).open_matches.unconfirmed_24h, 0);
const visits = [e('session_start', 0, { details: { first_session: true } }), e('game_ready', 1),
  e('tutorial_start', 2, { details: { tutorial: 'quick' }, mode: 'tutorial' }),
  e('first_shot', 3, { mode: 'tutorial' }), e('session_start', 910, { session_id: 'tomorrow' })];
assert.equal(run(visits, 2300).next_day_session_kst.eligible, 0);
assert.equal(run(visits, 2340).next_day_session_kst.rate, 1);
assert.equal(run(visits).first_session_shot.rate, 1);
assert.equal(run(visits).tutorial.quick.start, 1);
assert.equal(run(visits, 2340).first_session_steps.session_start.reached, 1);
assert.equal(run(visits.map(e => ({ ...e, environment: 'qa' }))).sessions, 0);
assert.equal(run(visits.map(e => ({ ...e, is_play: false }))).sessions, 0);
console.log('PASS play funnel: ordering, retries, scope, pending, tutorial, attribution and privacy');
